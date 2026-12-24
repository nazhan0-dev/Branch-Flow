const { S, PASS, assert, client, loginAs, suite, ok, newDriver } = require('../helper')
const jwt = require('jsonwebtoken')
const bcrypt = require('bcryptjs')
const tc = suite('ระบบกลางและล็อกอิน')
const LOGIN = 'POST /auth/login'

tc({ id: 'SYS-01', ep: 'GET /health', title: 'server ตอบว่าพร้อมใช้', expect: '200 { ok: true }' }, async () => {
    assert.deepEqual(ok(await S.anon.get('/health')), { ok: true })
})
tc({ id: 'SYS-02', ep: 'GET /ไม่มีจริง', title: 'เรียกเส้นที่ไม่มี', type: 'ข้อมูลผิด', expect: '404 พร้อม message' }, async () => {
    assert.ok(ok(await S.anon.get('/no-such-api'), 404).message)
})
tc({ id: 'SYS-03', ep: 'POST (ทุกเส้น)', title: 'JSON เสีย', type: 'ข้อมูลผิด', input: 'body = {"email":', expect: '400 ไม่ใช่ 500' }, async () => {
    ok(await S.anon.raw('POST', '/api/auth/login', { body: '{"email":', headers: { 'Content-Type': 'application/json' } }), 400)
})
tc({ id: 'SYS-04', ep: 'POST (ทุกเส้น)', title: 'body ใหญ่เกิน 1 MB', type: 'ข้อมูลผิด', input: 'body 1.1 MB', expect: '413' }, async () => {
    ok(await S.anon.post('/auth/login', { email: 'x'.repeat(1.1 * 1024 * 1024) }), 413)
})
tc({ id: 'SYS-05', ep: 'POST (ทุกเส้น)', title: 'กัน CSRF: Origin ที่ไม่อนุญาต', type: 'ความปลอดภัย', pri: 'สูง', input: 'Origin: https://evil.example', expect: '403' }, async () => {
    ok(await S.admin.post('/notifications/read-all', {}, { Origin: 'https://evil.example' }), 403)
})
tc({ id: 'SYS-06', ep: 'POST (ทุกเส้น)', title: 'Origin ของหน้าเว็บจริงใช้ได้ และได้ CORS header', type: 'ความปลอดภัย', input: 'Origin: http://localhost:5173', expect: '200 + Access-Control-Allow-Origin ตรงกัน' }, async () => {
    const r = await S.admin.post('/notifications/read-all', {}, { Origin: 'http://localhost:5173' })
    ok(r)
    assert.equal(r.headers.get('access-control-allow-origin'), 'http://localhost:5173')
    assert.equal(r.headers.get('access-control-allow-credentials'), 'true')
})

tc({ id: 'AUTH-01', ep: LOGIN, title: 'ล็อกอินสำเร็จครบ 4 บทบาท', pri: 'สูง', input: 'อีเมล + รหัสถูก', expect: '200, role ถูกต้อง, ไม่มี password ใน response' }, async () => {
    for (const [e, role] of [['admin', 'admin'], ['exec', 'executive'], ['a', 'branch'], ['driver', 'driver']]) {
        const d = ok(await client().login(`${e}@t.test`))
        assert.equal(d.user.role, role)
        assert.ok(!JSON.stringify(d).includes('$2'), 'มี hash รหัสผ่านหลุดออกมา')
    }
})
tc({ id: 'AUTH-02', ep: LOGIN, title: 'cookie เป็น httpOnly และ SameSite', type: 'ความปลอดภัย', pri: 'สูง', expect: 'Set-Cookie มี HttpOnly, SameSite=Lax' }, async () => {
    const r = await client().login('admin@t.test')
    assert.match(r.headers.get('set-cookie'), /HttpOnly/i)
    assert.match(r.headers.get('set-cookie'), /SameSite=Lax/i)
})
tc({ id: 'AUTH-03', ep: LOGIN, title: 'พนักงานสาขาได้ข้อมูลสาขาของตัวเอง', expect: '200, user.branch.code = A01' }, async () => {
    assert.equal(ok(await client().login('a@t.test')).user.branch.code, 'A01')
})
tc({ id: 'AUTH-04', ep: LOGIN, title: 'อีเมลตัวพิมพ์ใหญ่และมีช่องว่าง', type: 'ค่าขอบ', input: '"  ADMIN@T.TEST "', expect: '200' }, async () => {
    ok(await client().login('  ADMIN@T.TEST '))
})
tc({ id: 'AUTH-05', ep: LOGIN, title: 'รหัสผิดกับไม่มีอีเมลตอบเหมือนกัน', type: 'ความปลอดภัย', pri: 'สูง', expect: '401 ข้อความเดียวกันทั้งสองกรณี' }, async () => {
    const x = ok(await client().login('exec@t.test', 'wrong'), 401)
    const y = ok(await client().login('nobody@t.test', 'wrong'), 401)
    assert.equal(x.message, y.message)
})
tc({ id: 'AUTH-06', ep: LOGIN, title: 'ไม่กรอกอีเมลหรือรหัสผ่าน', type: 'ข้อมูลผิด', input: '{} / มีแค่ email / มีแค่ password', expect: '400 ทุกแบบ' }, async () => {
    for (const b of [{}, { email: 'admin@t.test' }, { password: PASS }]) ok(await client().post('/auth/login', b), 400)
})
tc({ id: 'AUTH-07', ep: LOGIN, title: 'ส่ง object แทนข้อความ (ลองแทรก SQL)', type: 'ความปลอดภัย', pri: 'สูง', input: '{ email: {"id":1}, password: {"id":1} } และ "\' OR 1=1 -- "', expect: '401 ไม่หลุดเข้าได้' }, async () => {
    ok(await client().post('/auth/login', { email: { id: 1 }, password: { id: 1 } }), 401)
    ok(await client().login("' OR 1=1 -- ", 'x'), 401)
})
tc({ id: 'AUTH-08', ep: LOGIN, title: 'บัญชีถูกปิด และพนักงานของสาขาที่ปิด', type: 'สิทธิ์', pri: 'สูง', expect: '401 ทั้งคู่' }, async () => {
    ok(await client().login('off@t.test'), 401)
    ok(await client().login('c@t.test'), 401)
})
tc({ id: 'AUTH-09', ep: LOGIN, title: 'ผิดครบ 5 ครั้ง ครั้งที่ 6 ถูกบล็อก แม้รหัสถูก', type: 'ความปลอดภัย', pri: 'สูง', input: 'ผิด 5 ครั้งต่อกัน', expect: '429 + Retry-After, อีเมลอื่นยังล็อกอินได้' }, async () => {
    const d = await newDriver()
    for (let i = 0; i < 5; i++) ok(await client().login(d.email, 'wrong'), 401)
    const r = await client().login(d.email)
    ok(r, 429)
    assert.ok(Number(r.headers.get('retry-after')) > 0)
    ok(await client().login('admin@t.test'))
})
tc({ id: 'AUTH-10', ep: LOGIN, title: 'ยิงรหัสผิดพร้อมกัน 15 ครั้ง ต้องไม่เกินโควตา 5', type: 'ทำพร้อมกัน', pri: 'กลาง', input: '15 request พร้อมกัน', expect: 'ตรวจรหัสจริง (401) ไม่เกิน 5 ที่เหลือ 429' }, async () => {
    const d = await newDriver()
    await S.db('UPDATE user SET password = ? WHERE id = ?', [await bcrypt.hash(PASS, 10), d.id]) // cost เท่าของจริง
    const rs = await Promise.all(Array.from({ length: 15 }, () => client().login(d.email, 'wrong')))
    const n = rs.filter((r) => r.status === 401).length
    assert.ok(n <= 5, `ลองรหัสได้ ${n} ครั้งจากโควตา 5`)
})
tc({ id: 'AUTH-11', ep: 'GET /auth/me', title: 'คืนผู้ใช้ปัจจุบัน', expect: '200, email ตรง, ไม่มี password' }, async () => {
    const d = ok(await S.a.get('/auth/me'))
    assert.equal(d.user.email, 'a@t.test')
    assert.equal(d.user.password, undefined)
})
tc({ id: 'AUTH-12', ep: 'GET /auth/me', title: 'token ปลอม / หมดอายุ / alg none', type: 'ความปลอดภัย', pri: 'สูง', expect: '401 ทุกแบบ' }, async () => {
    const none = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from(`{"id":${S.u.admin},"iat":9999999999}`).toString('base64url')}.`
    for (const t of ['garbage', jwt.sign({ id: S.u.admin }, 'other-secret'), jwt.sign({ id: S.u.admin }, process.env.SECRET, { expiresIn: -10 }), none]) {
        const c = client()
        c.setCookie(`token=${t}`)
        ok(await c.get('/auth/me'), 401)
    }
})
tc({ id: 'AUTH-13', ep: 'POST /auth/logout', title: 'ออกจากระบบแล้ว cookie ถูกล้าง', expect: '200 แล้ว /auth/me = 401' }, async () => {
    const c = await loginAs('a@t.test')
    ok(await c.post('/auth/logout'))
    ok(await c.get('/auth/me'), 401)
})
