import { html } from 'hono/html'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import { languageTags } from '../../shared/locale'
import type { C } from '../auth'
import { localeOf, messagesFor } from '../i18n'
import { type Rule, render, type Vars } from './rules'
import { type Cookies, encode, request, target } from './transport'

const credential = z
  .string()
  .max(1024)
  .refine((v) => !!v.trim() && !/[\r\n]/.test(v))
const approval = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('thanks') }),
  z.strictObject({ action: z.literal('comment'), comment: z.string().trim().min(1).max(1000) }),
  z.strictObject({ action: z.literal('login'), username: credential, password: credential }),
])
export type Approval = z.infer<typeof approval>

export function confirmation(c: C, rule: Rule, name: string, title: string) {
  const action = rule.action!
  const t = messagesFor(c).action
  const label = t[action]
  const fields =
    action === 'comment'
      ? html`<label>${t.commentField}<textarea name="comment" required maxlength="1000" rows="5"></textarea></label>`
      : action === 'login'
        ? html`<p>${t.loginNote}</p>
        <label>${t.username}<input name="username" required maxlength="1024"></label>
        <label>${t.password}<input type="password" name="password" required maxlength="1024" autocomplete="off"></label>`
        : html`<p>${t.thanksNote}</p>`
  c.header(
    'Content-Security-Policy',
    "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  )
  c.header('Referrer-Policy', 'same-origin')
  return c.html(html`<!doctype html><html lang="${languageTags[localeOf(c)]}"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1"><title>${t.page}</title>
    <style>body{max-width:32rem;margin:10vh auto;padding:1rem;font:1rem/1.6 system-ui;overflow-wrap:anywhere;color-scheme:light dark}
    input,textarea,button{display:block;box-sizing:border-box;width:100%;padding:.65rem;margin:.4rem 0 1rem;font:inherit}</style>
    <main><h1>${t.confirm(label)}</h1><p>${name} · ${new URL(rule.base).origin}</p><strong>${title}</strong>
    <form method="post" autocomplete="off">${fields}
    <p>${t.adminNote}</p>
    <button type="submit" name="action" value="${action}">${t.submit(label)}</button></form></main></html>`)
}

export async function readApproval(c: C, rule: Rule): Promise<Approval> {
  if (c.req.header('Content-Type')?.split(';')[0] !== 'application/x-www-form-urlencoded') throw new HTTPException(400)
  const input = approval.parse(await c.req.parseBody({ all: true }))
  if (input.action !== rule.action) throw new HTTPException(403)
  return input
}

export async function performAction(rule: Rule, jar: Cookies, vars: Vars, input?: Approval): Promise<void> {
  const before = rule.download?.before
  if (!input || input.action !== rule.action || !before?.path || before.pathselector || !rule.login)
    throw new HTTPException(403)
  const authorized = approval.parse(input)
  const url = target(rule, render(before.path, vars))
  if (!url || (authorized.action !== 'thanks' && before.method !== 'post')) throw new HTTPException(403)
  const values = { ...vars }
  if (authorized.action === 'comment') {
    if (before.inputs.text !== '{{ .Config.thankyou }}') throw new HTTPException(403)
    values['.Config.thankyou'] = authorized.comment
  }
  if (authorized.action === 'login') {
    if (before.inputs.username !== '{{ .Config.username }}' || before.inputs.password !== '{{ .Config.password }}')
      throw new HTTPException(403)
    values['.Config.username'] = authorized.username
    values['.Config.password'] = authorized.password
  }
  const params = Object.entries(before.inputs)
    .map(([key, pattern]) => {
      const value = render(pattern, values)
      if (!value) throw new HTTPException(400)
      return `${encodeURIComponent(key)}=${encode(rule, value)}`
    })
    .join('&')
  const post = before.method === 'post'
  const href = post || !params ? url : url + (url.includes('?') ? '&' : '?') + params
  await request(rule, href, post ? params : undefined, false, jar, vars, false, false)
}
