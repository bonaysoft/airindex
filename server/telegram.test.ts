import { expect, test } from 'vitest'
import { parseChannel } from './telegram'

const post = (body: string, q = '庆余年') => parseChannel('<div class="tgme_widget_message_text">' + body + '</div>', q)

test('[spec: telegram/videos] read dated headings, Chinese episodes, aliases and adjacent codes', () => {
  expect(post('📅 9月6日<br/>🎬 庆余年第二季第3集<br/>链接：https://115.com/s/ABC123<br>接收码: xyz1')).toMatchObject([
    { title: '🎬 庆余年 S02E03', provider: '115', category: [5000], passcode: 'xyz1' },
  ])
  expect(
    post('庆余年1-2季<br>https://pan.baidu.com/s/1asdf?pwd=abc1<br>https://www.123pan.com/s/xxx-yyy'),
  ).toMatchObject([{ provider: 'baidu', passcode: 'abc1', category: [5000] }, { provider: '123pan' }])
  expect(post('异形<br>简介：庆余年<br>https://115.com/s/abcd')).toEqual([])
  expect(post('庆余年<br>https://pan.quark.cn.example.org/s/abcdef')).toEqual([])
})
test('[spec: telegram/reliability] keep a digest entry paired with its own share', () => {
  expect(
    post('123456-庆余年 https://pan.quark.cn/s/abcdefgh<br>123457-其他剧 https://pan.quark.cn/s/ijklmnop'),
  ).toMatchObject([{ id: 'quark:abcdefgh' }])
  expect(() => parseChannel('<html>unavailable</html>', 'movie')).toThrow()
})
