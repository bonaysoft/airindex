import type { Definition } from '@/shared/api'
import { Input } from '@/shared/ui/input'
import { Label } from '@/shared/ui/label'
import { NativeSelect, NativeSelectOption } from '@/shared/ui/native-select'
import { cookieSignIn, type Field } from './model'

export function SignInMethod({
  definition,
  byCookie,
  change,
}: {
  definition: Pick<Definition, 'auth' | 'fields'>
  byCookie: boolean
  change: (byCookie: boolean) => void
}) {
  if (!cookieSignIn(definition)) return null
  return (
    <div className="grid gap-2">
      <Label htmlFor="sign-in-method">登录方式</Label>
      <NativeSelect
        id="sign-in-method"
        className="w-full"
        value={byCookie ? 'cookie' : 'account'}
        onChange={(e) => change(e.target.value === 'cookie')}
      >
        <NativeSelectOption value="account">账号密码</NativeSelectOption>
        <NativeSelectOption value="cookie">Cookie</NativeSelectOption>
      </NativeSelect>
    </div>
  )
}

export function Credentials({
  fields,
  values,
  change,
}: {
  fields: Field[]
  values: Record<string, string>
  change: (key: string, value: string) => void
}) {
  return (
    <>
      {fields.map((field) => (
        <div key={field.key} className="grid gap-2">
          <Label htmlFor={`credential-${field.key}`}>
            {field.label}
            {field.optional && <span className="text-muted-foreground">（可选）</span>}
          </Label>
          <Input
            id={`credential-${field.key}`}
            name={field.key}
            type={field.secret ? 'password' : 'text'}
            autoComplete="off"
            spellCheck={false}
            required={!field.optional}
            maxLength={field.long ? 8192 : 1024}
            value={values[field.key] ?? ''}
            onChange={(e) => change(field.key, e.target.value)}
          />
          {field.long && (
            <p className="text-muted-foreground text-xs">粘贴你登录该站点后的 Cookie，只使用你有权访问的账号。</p>
          )}
        </div>
      ))}
    </>
  )
}
