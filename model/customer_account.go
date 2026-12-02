package model

import (
	"errors"
	"math"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
)

// 客户结算方式：授信（先用后付）与预付（先付后用）。只用于账单对账。
const (
	SettlementTypeCredit  = "credit"
	SettlementTypePrepaid = "prepaid"
)

// MicroUSDPerUSD 授信额度与收款按整数微美元存储，避免浮点误差和各库 decimal 的差异。
const MicroUSDPerUSD = 1_000_000

// MaxCustomerAmountUSD 单笔收款与授信额度的上限（10 亿美元）。
const MaxCustomerAmountUSD = 1_000_000_000

var ErrCustomerPaymentNotFound = errors.New("customer payment not found")

// CustomerAccount 用户的客户结算账户，只用于账单，不影响能否调用和扣费。
// 没有这一行的用户视为「未设置」；设置后只能在授信与预付之间切换。
type CustomerAccount struct {
	Id                  int    `json:"id" gorm:"primaryKey"`
	UserId              int    `json:"user_id" gorm:"uniqueIndex;not null"`
	SettlementType      string `json:"settlement_type" gorm:"type:varchar(16);not null"`
	CreditLimitMicroUSD int64  `json:"credit_limit_micro_usd" gorm:"not null"`
	StartAt             int64  `json:"start_at" gorm:"not null"`
	CreatedAt           int64  `json:"created_at"`
	UpdatedAt           int64  `json:"updated_at"`
}

// CustomerPayment 管理员给客户录入的一笔收款；删除是硬删除，删除前的内容记在审计日志里。
type CustomerPayment struct {
	Id             int    `json:"id" gorm:"primaryKey"`
	UserId         int    `json:"user_id" gorm:"not null;index:idx_customer_payments_user_paid,priority:1"`
	AmountMicroUSD int64  `json:"amount_micro_usd" gorm:"not null"`
	PaidAt         int64  `json:"paid_at" gorm:"not null;index:idx_customer_payments_user_paid,priority:2"`
	Note           string `json:"note" gorm:"type:varchar(255)"`
	CreatedBy      int    `json:"created_by"`
	UpdatedBy      int    `json:"updated_by"`
	CreatedAt      int64  `json:"created_at"`
	UpdatedAt      int64  `json:"updated_at"`
}

// USDToMicroUSD 把已校验（有限、不超过 MaxCustomerAmountUSD）的美元金额四舍五入为微美元。
func USDToMicroUSD(usd float64) int64 {
	return int64(math.Round(usd * MicroUSDPerUSD))
}

func MicroUSDToUSD(micro int64) float64 {
	return float64(micro) / MicroUSDPerUSD
}

// GetCustomerAccount 返回用户的客户账户；未设置时返回 nil, nil。
func GetCustomerAccount(userId int) (*CustomerAccount, error) {
	var account CustomerAccount
	err := DB.Where("user_id = ?", userId).First(&account).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &account, nil
}

// ListCustomerAccounts 返回全部客户账户，客户汇总据此列出本期没有消费的账户。
func ListCustomerAccounts() ([]CustomerAccount, error) {
	var accounts []CustomerAccount
	err := DB.Order("user_id").Find(&accounts).Error
	return accounts, err
}

// SaveCustomerAccount 按 user_id 新建或修改账户；传入 tx 可与创建用户放进同一个事务。
func SaveCustomerAccount(tx *gorm.DB, account *CustomerAccount) error {
	now := common.GetTimestamp()
	var existing CustomerAccount
	err := tx.Where("user_id = ?", account.UserId).First(&existing).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		account.CreatedAt = now
		account.UpdatedAt = now
		return tx.Create(account).Error
	}
	if err != nil {
		return err
	}
	account.Id = existing.Id
	account.CreatedAt = existing.CreatedAt
	account.UpdatedAt = now
	return tx.Model(&existing).Updates(map[string]any{
		"settlement_type":        account.SettlementType,
		"credit_limit_micro_usd": account.CreditLimitMicroUSD,
		"start_at":               account.StartAt,
		"updated_at":             now,
	}).Error
}

// ListCustomerPayments 按收款日期倒序返回收款；until > 0 时只返回收款日期 ≤ until 的。
func ListCustomerPayments(userId int, until int64) ([]CustomerPayment, error) {
	query := DB.Where("user_id = ?", userId)
	if until > 0 {
		query = query.Where("paid_at <= ?", until)
	}
	var payments []CustomerPayment
	err := query.Order("paid_at DESC").Order("id DESC").Find(&payments).Error
	return payments, err
}

// SumCustomerPayments 按用户汇总收款日期 ≤ until 的收款（微美元）；没有收款的用户不在结果里。
func SumCustomerPayments(userIds []int, until int64) (map[int]int64, error) {
	sums := make(map[int]int64, len(userIds))
	if len(userIds) == 0 {
		return sums, nil
	}
	var rows []struct {
		UserId int
		Total  int64
	}
	err := DB.Model(&CustomerPayment{}).
		Select("user_id, COALESCE(SUM(amount_micro_usd), 0) AS total").
		Where("user_id IN ? AND paid_at <= ?", userIds, until).
		Group("user_id").
		Scan(&rows).Error
	if err != nil {
		return nil, err
	}
	for _, row := range rows {
		sums[row.UserId] = row.Total
	}
	return sums, nil
}

// GetCustomerPayment 读取属于该用户的一笔收款；不存在或属于别人时返回 ErrCustomerPaymentNotFound。
func GetCustomerPayment(userId, paymentId int) (*CustomerPayment, error) {
	var payment CustomerPayment
	err := DB.Where("id = ? AND user_id = ?", paymentId, userId).First(&payment).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, ErrCustomerPaymentNotFound
	}
	if err != nil {
		return nil, err
	}
	return &payment, nil
}

// CreateCustomerPayment 写入一笔收款；传入 tx 可与创建用户放进同一个事务。
func CreateCustomerPayment(tx *gorm.DB, payment *CustomerPayment) error {
	now := common.GetTimestamp()
	payment.CreatedAt = now
	payment.UpdatedAt = now
	return tx.Create(payment).Error
}

// UpdateCustomerPayment 修改收款的金额、日期、备注和最后操作人。
func UpdateCustomerPayment(payment *CustomerPayment) error {
	payment.UpdatedAt = common.GetTimestamp()
	return DB.Model(&CustomerPayment{}).
		Where("id = ? AND user_id = ?", payment.Id, payment.UserId).
		Updates(map[string]any{
			"amount_micro_usd": payment.AmountMicroUSD,
			"paid_at":          payment.PaidAt,
			"note":             payment.Note,
			"updated_by":       payment.UpdatedBy,
			"updated_at":       payment.UpdatedAt,
		}).Error
}

func DeleteCustomerPayment(userId, paymentId int) error {
	return DB.Where("id = ? AND user_id = ?", paymentId, userId).Delete(&CustomerPayment{}).Error
}

// CustomerName 账单里显示的客户或操作人身份。
type CustomerName struct {
	Id          int    `json:"id"`
	Username    string `json:"username"`
	DisplayName string `json:"display_name"`
}

// GetCustomerNames 按 id 批量取用户名和显示名，包含已软删除的用户。
func GetCustomerNames(userIds []int) (map[int]CustomerName, error) {
	names := make(map[int]CustomerName, len(userIds))
	if len(userIds) == 0 {
		return names, nil
	}
	var rows []CustomerName
	err := DB.Unscoped().Model(&User{}).Select("id", "username", "display_name").Where("id IN ?", userIds).Find(&rows).Error
	if err != nil {
		return nil, err
	}
	for _, row := range rows {
		names[row.Id] = row
	}
	return names, nil
}
