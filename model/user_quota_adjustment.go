package model

import (
	"errors"

	"github.com/QuantumNous/new-api/common"
	"github.com/shopspring/decimal"
	"gorm.io/gorm"
)

var (
	ErrInvalidUserQuotaAdjustment = errors.New("invalid user quota adjustment")
	ErrUserQuotaPermission        = errors.New("cannot adjust quota for this user role")
)

// UserQuotaAdjustment is the immutable database snapshot of a committed manual
// adjustment. Pending relay deductions in the quota cache are not part of it.
type UserQuotaAdjustment struct {
	UserID   int
	Username string
	Before   int
	After    int

	// 本次调整同时计入客户账户时的结果；未指定计入口径时为零值。
	BillingType           string
	CreditLimitMicroUSD   int64
	PaymentID             int
	PaymentAmountMicroUSD int64
	BillingAt             int64
}

// 单笔手动调整额度最多计入客户账户的金额为 10 亿美元，与授信、收款的上限一致。
const maxQuotaBillingMicroUSD = MaxCustomerAmountUSD * MicroUSDPerUSD

// AdjustUserQuota 手动增减用户额度。billingType 非空时（只能是 add 模式）把本次调整
// 同时计入客户账户：credit 调高授信额度，paid 记一笔收款，供账单判断剩余金额。
func AdjustUserQuota(userID, operatorID, operatorRole int, mode string, value int, billingType string) (*UserQuotaAdjustment, error) {
	if userID <= 0 || (mode != "add" && mode != "subtract" && mode != "override") {
		return nil, ErrInvalidUserQuotaAdjustment
	}
	if mode != "override" && value <= 0 {
		return nil, ErrInvalidUserQuotaAdjustment
	}
	if value > common.MaxWalletQuota || value < -common.MaxWalletQuota {
		return nil, ErrWalletQuotaLimitExceeded
	}
	if billingType != "" {
		if mode != "add" || (billingType != "credit" && billingType != "paid") {
			return nil, ErrInvalidUserQuotaAdjustment
		}
	}

	var adjustment UserQuotaAdjustment
	err := DB.Transaction(func(tx *gorm.DB) error {
		var user User
		if err := lockForUpdate(tx).First(&user, userID).Error; err != nil {
			return err
		}
		if operatorRole != common.RoleRootUser && operatorRole <= user.Role {
			return ErrUserQuotaPermission
		}
		if user.Quota > common.MaxWalletQuota || user.Quota < -common.MaxWalletQuota {
			return ErrWalletQuotaLimitExceeded
		}
		quota := decimal.NewFromInt(int64(value))
		switch mode {
		case "add":
			quota = decimal.NewFromInt(int64(user.Quota)).Add(quota)
		case "subtract":
			quota = decimal.NewFromInt(int64(user.Quota)).Sub(quota)
		}
		after, err := common.WalletQuotaFromDecimalStrict(quota)
		if err != nil {
			return ErrWalletQuotaLimitExceeded
		}
		// An unchanged override is a successful operation, including on MySQL
		// configurations that count only changed rows in RowsAffected.
		if after != user.Quota {
			result := tx.Model(&User{}).Where("id = ?", userID).Update("quota", after)
			if result.Error != nil {
				return result.Error
			}
			if result.RowsAffected != 1 {
				return gorm.ErrRecordNotFound
			}
		}
		adjustment = UserQuotaAdjustment{UserID: user.Id, Username: user.Username, Before: user.Quota, After: after}
		if billingType != "" {
			if err := applyQuotaBilling(tx, &user, operatorID, billingType, value, &adjustment); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}

	// Apply only the committed difference, preserving outstanding reservations.
	// Both balances are bounded above, so their difference fits in int64.
	delta := int64(adjustment.After) - int64(adjustment.Before)
	if delta != 0 {
		if err := cacheIncrUserQuota(userID, delta); err != nil {
			common.SysError(common.LogText("failed to sync manual quota adjustment for user %d: %s", userID, err))
		}
		if delta > 0 {
			rearmWalletQuotaReminderIfRecovered(userID)
		}
	}
	return &adjustment, nil
}

// applyQuotaBilling 把一次「增加额度」并入客户账户：credit 记为授信额度，paid 记为一笔收款。
// 没有账户时按所选口径新建；授信加到已有账户的授信额度上，已付保留原结算方式。
func applyQuotaBilling(tx *gorm.DB, user *User, operatorID int, billingType string, value int, adjustment *UserQuotaAdjustment) error {
	micro := USDToMicroUSD(float64(value) / common.QuotaPerUnit)
	if micro <= 0 || micro > maxQuotaBillingMicroUSD {
		return ErrInvalidUserQuotaAdjustment
	}
	now := common.GetTimestamp()
	var account CustomerAccount
	err := tx.Where("user_id = ?", user.Id).First(&account).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		account = CustomerAccount{UserId: user.Id, StartAt: now, SettlementType: SettlementTypePrepaid}
	} else if err != nil {
		return err
	}
	if billingType == "credit" {
		account.SettlementType = SettlementTypeCredit
		account.CreditLimitMicroUSD += micro
	}
	if err := SaveCustomerAccount(tx, &account); err != nil {
		return err
	}
	adjustment.BillingType = billingType
	adjustment.CreditLimitMicroUSD = account.CreditLimitMicroUSD
	adjustment.BillingAt = now
	if billingType == "paid" {
		payment := CustomerPayment{
			UserId:         user.Id,
			AmountMicroUSD: micro,
			PaidAt:         now,
			Note:           "调整额度",
			CreatedBy:      operatorID,
			UpdatedBy:      operatorID,
		}
		if err := CreateCustomerPayment(tx, &payment); err != nil {
			return err
		}
		adjustment.PaymentID = payment.Id
		adjustment.PaymentAmountMicroUSD = payment.AmountMicroUSD
	}
	return nil
}
