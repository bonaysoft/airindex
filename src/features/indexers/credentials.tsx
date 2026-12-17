import { Input } from '@/shared/ui/input'
import { Label } from '@/shared/ui/label'
import { messages } from './messages'
import type { Field } from './model'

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
            {field.optional && <span className="text-muted-foreground">{messages().fields.optional}</span>}
          </Label>
          <Input
            id={`credential-${field.key}`}
            name={field.key}
            type={field.secret ? 'password' : 'text'}
            autoComplete="off"
            spellCheck={false}
            required={!field.optional}
            maxLength={1024}
            value={values[field.key] ?? ''}
            onChange={(e) => change(field.key, e.target.value)}
          />
        </div>
      ))}
    </>
  )
}
