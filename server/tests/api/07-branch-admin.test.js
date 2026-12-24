const { S, PASS, assert, client, loginAs, suite, ok, uniq, approved, newRequest, status } = require('../helper')
const tc = suite('จัดการสาขา')
const br = (o = {}) => ({ code: uniq('N').slice(-8), name: 'สาขาใหม่', region: 'กรุงเทพฯ', address: 'ถ.ทดสอบ', lat: 13.7, lng: 100.5, ...o })
const staff = (o = {}) => ({ name: 'พนักงานใหม่', email: `${uniq('s').toLowerCase()}@t.test`, password: PASS, ...o })
const newBranch = async () => { const s = staff(); return { ...ok(await S.admin.post('/branches', br({ staff: s })), 201), email: s.email } }
const CB = 'POST /branches', UB = 'PATCH /branches/:id'

tc({ id: 'BA-01', ep: CB, title: 'เปิดสาขาพร้อมพนักงาน', pri: 'สูง', expect: '201 สต็อก 0 ทุกสินค้า, ร่างล็อตแรก, พนักงานล็อกอินได้' }, async () => {
    const b = await newBranch()
    assert.equal(b.drafted, true)
    const st = ok(await (await loginAs(b.email)).get(`/branches/${b.id}/stock`))
    assert.ok(st.length === b.products && st.every((x) => x.qty === 0))
})
tc({ id: 'BA-02', ep: CB, title: 'ข้อมูลผิด', type: 'ข้อมูลผิด', input: 'code 1 ตัว/ไทย, ไม่มีชื่อ, พิกัดนอกไทย, สลับ lat/lng, ไม่มีพิกัด', expect: '400 ทุกแบบ' }, async () => {
    for (const o of [{ code: 'A' }, { code: 'กขค' }, { name: '' }, { lat: 35.6, lng: 139.7 }, { lat: 100.5, lng: 13.7 }, { lat: undefined }]) ok(await S.admin.post('/branches', br(o)), 400)
})
tc({ id: 'BA-03', ep: CB, title: 'รหัสสาขาซ้ำ และอีเมลพนักงานซ้ำต้องไม่เหลือสาขาครึ่ง ๆ', type: 'ข้อมูลผิด', pri: 'สูง', expect: '409 ทั้งคู่ และไม่มีสาขาถูกสร้าง' }, async () => {
    ok(await S.admin.post('/branches', br({ code: 'a01' })), 409)
    const b = br({ staff: staff({ email: 'a@t.test' }) })
    ok(await S.admin.post('/branches', b), 409)
    assert.equal(await S.one('SELECT id FROM branch WHERE code = ?', [b.code]), null)
})
tc({ id: 'BA-04', ep: UB, title: 'แก้ชื่ออย่างเดียว ฟิลด์อื่นไม่เปลี่ยน', expect: '200 region และพิกัดเท่าเดิม' }, async () => {
    const b = await newBranch()
    ok(await S.admin.patch(`/branches/${b.id}`, { name: 'ชื่อใหม่' }))
    const d = ok(await S.admin.get(`/admin/branches/${b.id}`))
    assert.deepEqual([d.name, d.region, Number(d.lat)], ['ชื่อใหม่', 'กรุงเทพฯ', 13.7])
})
tc({ id: 'BA-05', ep: UB, title: 'ปิดสาขา', pri: 'สูง', pre: 'มีคำขอ pending', expect: 'คำขอถูกยกเลิก, พนักงานถูกตัด (401), เปิดใหม่แล้วใช้ได้' }, async () => {
    const b = await newBranch(), c = await loginAs(b.email)
    const id = await newRequest([[S.p.P1, 1]], c)
    ok(await S.admin.patch(`/branches/${b.id}`, { active: false }))
    assert.equal(await status('replenish_request', id), 'cancelled')
    ok(await c.get('/auth/me'), 401)
    ok(await S.admin.patch(`/branches/${b.id}`, { active: true }))
    ok(await c.get('/auth/me'))
})
tc({ id: 'BA-06', ep: UB, title: 'ปิดสาขาที่มีของอนุมัติแล้ว / แก้คลังกลาง', type: 'สถานะ', pri: 'สูง', expect: '409, 404' }, async () => {
    const b = await newBranch()
    await approved([[S.p.P1, 1]], await loginAs(b.email))
    ok(await S.admin.patch(`/branches/${b.id}`, { active: false }), 409)
    ok(await S.admin.patch(`/branches/${S.wh}`, { name: 'x' }), 404)
})
tc({ id: 'BA-07', ep: UB, title: 'active ไม่ใช่ boolean', type: 'ข้อมูลผิด', pri: 'สูง', input: 'active: "true" หรือ 1', expect: '400 (ไม่ใช่ปิดสาขาและยกเลิกคำขอ)' }, async () => {
    const b = await newBranch()
    const r = await S.admin.patch(`/branches/${b.id}`, { active: 'true' })
    const on = (await S.one('SELECT active FROM branch WHERE id = ?', [b.id])).active
    assert.equal(r.status, 400, `ได้ ${r.status} และสาขา active = ${on}`)
})
tc({ id: 'BA-08', ep: 'GET /admin/branches/:id', title: 'ข้อมูลสาขาและพนักงาน', expect: '200 ไม่มี password; คลังกลาง/ไม่มีจริง = 404; abc = 400' }, async () => {
    const d = ok(await S.admin.get(`/admin/branches/${S.A}`))
    assert.ok(d.users.length && !('password' in d.users[0]))
    for (const [i, s] of [[S.wh, 404], [99999, 404], ['abc', 400]]) ok(await S.admin.get(`/admin/branches/${i}`), s)
})
tc({ id: 'BA-09', ep: 'GET /admin/regions', title: 'รายชื่อภาคไม่ซ้ำ', expect: '200 array ข้อความไม่ซ้ำ' }, async () => {
    const d = ok(await S.admin.get('/admin/regions'))
    assert.equal(new Set(d).size, d.length)
})
tc({ id: 'BA-10', ep: 'POST /branches/:id/users', title: 'เพิ่มพนักงาน', pri: 'สูง', expect: '201 ล็อกอินได้; อีเมลซ้ำ 409; รหัสสั้น 400; สาขาไม่มีจริง 404' }, async () => {
    const s = staff()
    ok(await S.admin.post(`/branches/${S.A}/users`, s), 201)
    assert.equal(ok(await client().login(s.email)).user.branchId, S.A)
    ok(await S.admin.post(`/branches/${S.A}/users`, s), 409)
    ok(await S.admin.post(`/branches/${S.A}/users`, staff({ password: '123' })), 400)
    ok(await S.admin.post('/branches/99999/users', staff()), 404)
})
tc({ id: 'BA-11', ep: 'PATCH /branch-users/:id', title: 'ปิดบัญชีพนักงาน', type: 'ความปลอดภัย', pri: 'สูง', expect: 'session เดิม 401; ค่าไม่ใช่ boolean 400; id ของ Admin 404' }, async () => {
    const b = await newBranch(), c = await loginAs(b.email)
    ok(await S.admin.patch(`/branch-users/${b.staff.id}`, { enabled: 'false' }), 400)
    ok(await S.admin.patch(`/branch-users/${b.staff.id}`, { enabled: false }))
    ok(await c.get('/auth/me'), 401)
    ok(await S.admin.patch(`/branch-users/${S.u.admin}`, { enabled: false }), 404)
})
tc({ id: 'BA-12', ep: 'POST /branch-users/:id/password', title: 'ตั้งรหัสใหม่ให้พนักงาน', type: 'ความปลอดภัย', pri: 'สูง', expect: 'session เก่า 401, รหัสใหม่ใช้ได้; id ของ Admin 404' }, async () => {
    const b = await newBranch(), c = await loginAs(b.email)
    await new Promise((r) => setTimeout(r, 1100))
    ok(await S.admin.post(`/branch-users/${b.staff.id}/password`, { password: 'NewPass@99' }))
    ok(await c.get('/auth/me'), 401)
    ok(await client().login(b.email, 'NewPass@99'))
    ok(await S.admin.post(`/branch-users/${S.u.admin}/password`, { password: 'NewPass@99' }), 404)
})
