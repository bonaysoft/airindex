import { z } from 'zod'

const text = z.string().min(1)
export const headerRule = z.record(
  z
    .string()
    .regex(
      /^(?:referer|accept|user-agent|cookie|authorization|x-api-key|api-key|x-csrf-token|x-milkie-auth|x-postman-token)$/i,
    ),
  z.array(text).nonempty(),
)
const selector = z.strictObject({
  selector: text,
  attribute: text.optional(),
  optional: z.boolean().optional(),
  filters: z.array(z.strictObject({ name: z.literal('regexp'), args: text })).optional(),
})
export const loginRule = z
  .strictObject({
    method: z.enum(['get', 'post', 'form', 'cookie']),
    path: text.optional(),
    form: text.optional(),
    submitpath: text.optional(),
    selectors: z.boolean().optional(),
    selectorinputs: z.record(text, selector).optional(),
    captcha: z.strictObject({ type: z.literal('image'), selector: text, input: text }).optional(),
    headers: headerRule.optional(),
    cookies: z.array(text).optional(),
    inputs: z.record(text, z.union([z.string(), z.number(), z.boolean()]).transform(String)).default({}),
    test: z.strictObject({ path: text, selector: text }).optional(),
    error: z.array(z.strictObject({ selector: text, message: z.object({}).optional() })).default([]),
  })
  .refine(
    (l) =>
      (l.method === 'cookie' || !!l.path) &&
      !('visitor_test' in l.inputs) &&
      (l.method !== 'cookie' || l.inputs.cookie === '{{ .Config.cookie }}'),
  )

export function loginFields(
  login: z.output<typeof loginRule> | undefined,
  settings: { name?: string; type: string; default?: string }[],
): string[] {
  if (!login) return []
  const fields = new Set<string>()
  if (login.captcha || login.method === 'cookie') fields.add('cookie')
  const references = new Set(
    Object.values(login.inputs).flatMap((v) => Array.from(v.matchAll(/\.Config\.([\w-]+)/g), (m) => m[1])),
  )
  for (const { name, type } of settings) {
    if (!name) continue
    if (
      ['useragent', 'csrf_token'].includes(name) ||
      (login.method === 'get' && ['apikey', 'passkey'].includes(name)) ||
      (!login.captcha && ['text', 'password'].includes(type) && references.has(name))
    )
      fields.add(name)
  }
  return [...fields]
}
