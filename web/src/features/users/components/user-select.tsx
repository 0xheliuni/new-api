/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { Check, ChevronsUpDown } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { useDebounce } from '@/hooks/use-debounce'
import { requireServerSuccess } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'

import { getUsers, searchUsers } from '../api'

const PAGE_SIZE = 20

export type UserSelectOption = {
  id: number
  username: string
  display_name: string
}

interface UserSelectProps {
  value?: number
  onChange: (user: UserSelectOption | undefined) => void
  /** 没有选中用户时按钮上的文字。 */
  placeholder: string
  /** 设置后列表顶部多一项，选中即清空。 */
  clearLabel?: string
  className?: string
  'aria-label': string
}

/**
 * 远程搜索的用户下拉：打开时列出最近的 20 个用户，输入后按用户名、显示名、
 * 邮箱或 ID 搜索全部用户，底部「加载更多」翻页。
 */
export function UserSelect(props: UserSelectProps) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const keyword = useDebounce(search.trim(), 250)

  const list = useInfiniteQuery({
    queryKey: ['user-select', 'list', keyword],
    queryFn: async ({ pageParam }) => {
      const response = keyword
        ? await searchUsers({ keyword, p: pageParam, page_size: PAGE_SIZE })
        : await getUsers({ p: pageParam, page_size: PAGE_SIZE })
      const data = requireServerSuccess(response).data
      return { items: data?.items ?? [], total: data?.total ?? 0 }
    },
    initialPageParam: 1,
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((count, page) => count + page.items.length, 0)
      return loaded < last.total ? pages.length + 1 : undefined
    },
    enabled: open,
  })

  // 从 URL 打开页面时，选中的用户不一定在已加载的列表里，按 ID 搜一次拿名字。
  const selected = useQuery({
    queryKey: ['user-select', 'selected', props.value],
    queryFn: async () => {
      const response = await searchUsers({
        keyword: String(props.value),
        page_size: PAGE_SIZE,
      })
      const items = requireServerSuccess(response).data?.items ?? []
      return items.find((user) => user.id === props.value) ?? null
    },
    enabled: props.value != null,
    staleTime: 5 * 60 * 1000,
  })

  const users = list.data?.pages.flatMap((page) => page.items) ?? []

  let label = props.placeholder
  if (props.value != null) {
    label = selected.data?.username ?? `#${props.value}`
  }

  const choose = (user: UserSelectOption | undefined) => {
    props.onChange(
      user
        ? {
            id: user.id,
            username: user.username,
            display_name: user.display_name,
          }
        : undefined
    )
    setOpen(false)
    setSearch('')
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            type='button'
            variant='outline'
            role='combobox'
            aria-expanded={open}
            aria-label={props['aria-label']}
            className={cn(
              'h-8 w-full justify-between gap-2 px-2.5 text-sm font-normal',
              props.value == null && 'text-muted-foreground',
              props.className
            )}
          />
        }
      >
        <span className='truncate'>{label}</span>
        <ChevronsUpDown
          aria-hidden='true'
          className='size-4 shrink-0 opacity-50'
        />
      </PopoverTrigger>
      <PopoverContent
        align='start'
        className='w-[var(--anchor-width)] min-w-64 p-0'
      >
        <Command shouldFilter={false}>
          <CommandInput
            placeholder={t('Search users...')}
            value={search}
            onValueChange={setSearch}
          />
          <CommandList className='max-h-72'>
            <CommandEmpty>
              {list.isLoading ? t('Loading...') : t('No users found')}
            </CommandEmpty>
            <CommandGroup>
              {props.clearLabel && !keyword && (
                <CommandItem value='__all__' onSelect={() => choose(undefined)}>
                  <Check
                    aria-hidden='true'
                    className={cn(
                      'size-4',
                      props.value == null ? 'opacity-100' : 'opacity-0'
                    )}
                  />
                  {props.clearLabel}
                </CommandItem>
              )}
              {users.map((user) => (
                <CommandItem
                  key={user.id}
                  value={String(user.id)}
                  onSelect={() => choose(user)}
                >
                  <Check
                    aria-hidden='true'
                    className={cn(
                      'size-4',
                      props.value === user.id ? 'opacity-100' : 'opacity-0'
                    )}
                  />
                  <span className='min-w-0 flex-1'>
                    <span className='block truncate font-medium'>
                      {user.username}
                    </span>
                    {user.display_name &&
                      user.display_name !== user.username && (
                        <span className='text-muted-foreground block truncate text-xs'>
                          {user.display_name}
                        </span>
                      )}
                  </span>
                  <span className='text-muted-foreground text-xs tabular-nums'>
                    #{user.id}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
          {list.hasNextPage && (
            <div className='border-t p-1'>
              <Button
                type='button'
                variant='ghost'
                size='sm'
                className='w-full'
                disabled={list.isFetchingNextPage}
                onClick={() => list.fetchNextPage()}
              >
                {t('Load more')}
              </Button>
            </div>
          )}
        </Command>
      </PopoverContent>
    </Popover>
  )
}
