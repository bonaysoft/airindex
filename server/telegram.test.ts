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

test('[spec: telegram/drives] associate titles and encoded Tianyi access codes in multi-title posts', () => {
  const body =
    '韩剧分享三<br>庆余年<br>链接：https://cloud.189.cn/t/Abc123' +
    encodeURIComponent('（访问码：aB12）') +
    '<br>其他剧<br>链接：https://cloud.189.cn/t/Def456'
  expect(post(body)).toMatchObject([{ id: 'tianyi:Abc123', passcode: 'aB12', title: '庆余年' }])
  expect(post('庆余年<br>https://cloud.189.cn/web/share?code=Abc123&accessCode=xy12')).toMatchObject([
    { url: 'https://cloud.189.cn/t/Abc123', passcode: 'xy12' },
  ])
  expect(post('庆余年<br>https://cloud.189.cn/t/%ZZ')).toEqual([])
})
test('[spec: telegram/drives] normalize mobile aliases and retain share codes', () => {
  for (const link of [
    'yun.139.com/shareweb/#/w/i/Abc123?pwd=ab12',
    'caiyun.139.com/w/i/Abc123?pwd=ab12',
    'caiyun.139.com/m/i?Abc123&pwd=ab12',
    'caiyun.feixin.10086.cn/Abc123?pwd=ab12',
  ]) {
    expect(post('庆余年<br>https://' + link)).toMatchObject([
      { id: 'mobile:Abc123', url: 'https://yun.139.com/shareweb/#/w/i/Abc123', passcode: 'ab12' },
    ])
  }
  expect(post('庆余年<br>https://www.guangyapan.com/s/123_abc?shareCode=AB12')).toMatchObject([
    { id: 'guangya:123_abc', passcode: 'AB12' },
  ])
  expect(post('庆余年<br>https://mypikpak.com/s/123_abc/Folder-1?pass_code=AB12')).toMatchObject([
    { id: 'pikpak:123_abc', passcode: 'AB12' },
  ])
})

test('[spec: telegram/drives] recognize PikPak posts with a title below the link', () => {
  expect(post('https://mypikpak.com/s/Abc123<br>庆余年 第二季<br>https://t.me/example')).toMatchObject([
    { id: 'pikpak:Abc123', title: '庆余年  S02' },
  ])
})
