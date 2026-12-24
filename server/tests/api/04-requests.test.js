const { S, assert, suite, ok, newProduct, newRequest, approved, newTrip, whStock, brStock, status } = require('../helper')
const { submitDueDrafts } = require('../../services/replenish')
const tc = suite('คำขอเติมสินค้า')
const one = (p, q) => ({ items: [{ product_id: p, qty: q }] })
// สร้างร่างอัตโนมัติจริงโดยนับสต็อกให้เหลือน้อย
const newDraft = async () => {
    const p = await newProduct(100)
    await S.db("UPDATE replenish_request SET status = 'cancelled' WHERE status = 'draft'")
    ok(await S.a.post(`/branches/${S.A}/stock-count`, { items: [{ product_id: p, counted: 5 }] }))
    const r = await S.one("SELECT id FROM replenish_request WHERE status = 'draft' AND branch_id = ?", [S.A])
    return { id: r.id, p }
}

tc({ id: 'REQ-01', ep: 'GET /requests', title: 'สาขาเห็นเฉพาะของตัวเอง แม้ส่ง branch_id อื่น', type: 'สิทธิ์', pri: 'สูง', input: '?branch_id=<สาขาบี>', expect: 'ทุกแถวเป็นสาขาเอ' }, async () => {
    await newRequest(); await newRequest([[S.p.P1, 1]], S.b)
    const d = ok(await S.a.get(`/requests?branch_id=${S.B}`))
    assert.ok(d.length && d.every((r) => r.branchId === S.A))
})
tc({ id: 'REQ-02', ep: 'GET /requests', title: 'กรองตามสถานะและสาขา', input: '?status=pending,approved&branch_id=', expect: '200 ตรงตัวกรอง' }, async () => {
    await approved()
    const d = ok(await S.admin.get(`/requests?status=pending,approved&branch_id=${S.A}`))
    assert.ok(d.length && d.every((r) => ['pending', 'approved'].includes(r.status) && r.branchId === S.A))
})
tc({ id: 'REQ-03', ep: 'GET /requests', title: 'คำขอด่วนอยู่บนสุด และน้ำหนักรวมถูก', input: 'P3 (10 กก.) x 100 ด่วน', expect: 'แถวแรก urgent, weightTon = 1' }, async () => {
    const id = ok(await S.a.post('/requests', { ...one(S.p.P3, 100), priority: 'urgent' }), 201).id
    const d = ok(await S.admin.get('/requests'))
    assert.equal(d[0].priority, 'urgent')
    assert.equal(d.find((r) => r.id === id).weightTon, 1)
})
tc({ id: 'REQ-04', ep: 'GET /requests', title: 'branch_id ไม่ใช่ตัวเลข', type: 'ข้อมูลผิด', input: '?branch_id=abc (Admin)', expect: '400 ไม่ใช่ 500' }, async () => {
    ok(await S.admin.get('/requests?branch_id=abc'), 400)
})
tc({ id: 'REQ-05', ep: 'GET /requests/:id', title: 'Admin เห็นยอดคลัง สาขาไม่เห็น', type: 'สิทธิ์', pri: 'สูง', expect: 'สาขาไม่มีฟิลด์ warehouseAvailable' }, async () => {
    const id = await newRequest()
    assert.ok('warehouseAvailable' in ok(await S.admin.get(`/requests/${id}`)).items[0])
    assert.ok(!('warehouseAvailable' in ok(await S.a.get(`/requests/${id}`)).items[0]))
})
tc({ id: 'REQ-06', ep: 'GET /requests/:id', title: 'คำขอสาขาอื่น และไม่มีจริง', type: 'สิทธิ์', pri: 'สูง', expect: '403, 404' }, async () => {
    ok(await S.b.get(`/requests/${await newRequest()}`), 403)
    ok(await S.admin.get('/requests/999999'), 404)
})
tc({ id: 'REQ-07', ep: 'GET /requests/:id', title: 'id ไม่ใช่ตัวเลข', type: 'ข้อมูลผิด', input: '/requests/abc', expect: '400 หรือ 404 ไม่ใช่ 500' }, async () => {
    const r = await S.admin.get('/requests/abc')
    assert.ok([400, 404].includes(r.status), `ได้ ${r.status}`)
})
tc({ id: 'REQ-08', ep: 'POST /requests', title: 'สาขาสั่งเอง', pri: 'สูง', input: 'P1 x 10, ด่วน, note', expect: '201 code RQ-…, pending, source = branch, แจ้ง Admin' }, async () => {
    const d = ok(await S.a.post('/requests', { ...one(S.p.P1, 10), priority: 'urgent', note: 'ลูกค้าสั่งจอง' }), 201)
    assert.equal(d.code, `RQ-${2000 + d.id}`)
    const r = ok(await S.a.get(`/requests/${d.id}`))
    assert.deepEqual([r.status, r.source, r.priority, r.note], ['pending', 'branch', 'urgent', 'ลูกค้าสั่งจอง'])
    assert.ok(ok(await S.admin.get('/notifications')).items.some((n) => n.link === `/admin/requests/${d.id}`))
})
tc({ id: 'REQ-09', ep: 'POST /requests', title: 'สาขาส่ง branch_id ของสาขาอื่นมาด้วย', type: 'ความปลอดภัย', pri: 'สูง', input: 'branch_id = สาขาบี', expect: 'สร้างให้สาขาตัวเองเท่านั้น' }, async () => {
    const d = ok(await S.a.post('/requests', { ...one(S.p.P1, 1), branch_id: S.B }), 201)
    assert.equal(ok(await S.admin.get(`/requests/${d.id}`)).branch_id, S.A)
})
tc({ id: 'REQ-10', ep: 'POST /requests', title: 'Admin เสนอเติมให้สาขา', expect: '201 source = hq; ไม่ส่ง branch_id = 400' }, async () => {
    const d = ok(await S.admin.post('/requests', { ...one(S.p.P1, 1), branch_id: S.B }), 201)
    assert.equal(ok(await S.b.get(`/requests/${d.id}`)).source, 'hq')
    ok(await S.admin.post('/requests', one(S.p.P1, 1)), 400)
})
tc({ id: 'REQ-11', ep: 'POST /requests', title: 'Admin เสนอให้สาขาปิด / คลังกลาง / ไม่มีจริง', type: 'ข้อมูลผิด', expect: '409, 404, 404' }, async () => {
    for (const [b, s] of [[S.C, 409], [S.wh, 404], [99999, 404]]) ok(await S.admin.post('/requests', { ...one(S.p.P1, 1), branch_id: b }), s)
})
tc({ id: 'REQ-12', ep: 'POST /requests', title: 'รายการสินค้าผิด', type: 'ข้อมูลผิด', input: 'ไม่มี items, ว่าง, ซ้ำ, qty 0/-1/1.5/1000001, สินค้าไม่มีจริง', expect: '400 ทุกแบบ' }, async () => {
    const p = S.p.P1
    for (const b of [{}, { items: [] }, { items: 'x' }, { items: [{ product_id: p, qty: 1 }, { product_id: p, qty: 2 }] }, one(999999, 1), ...[0, -1, 1.5, 1000001].map((q) => one(p, q))]) ok(await S.a.post('/requests', b), 400)
})
tc({ id: 'REQ-13', ep: 'POST /requests', title: 'note เป็นตัวเลข / items มี null', type: 'ข้อมูลผิด', input: 'note: 123 / items: [null]', expect: 'ไม่ใช่ 500' }, async () => {
    const x = await S.a.post('/requests', { ...one(S.p.P1, 1), note: 123 })
    const y = await S.a.post('/requests', { items: [null] })
    assert.ok(x.status < 500 && y.status < 500, `note ตัวเลขได้ ${x.status}, item null ได้ ${y.status}`)
})
tc({ id: 'REQ-14', ep: 'POST /requests', title: 'สร้างคำขอพร้อมกัน 10 ใบ', type: 'ทำพร้อมกัน', pri: 'สูง', expect: '201 ทั้ง 10 ใบ' }, async () => {
    const rs = await Promise.all(Array.from({ length: 10 }, () => S.a.post('/requests', one(S.p.P1, 1))))
    const bad = rs.filter((r) => r.status !== 201)
    assert.equal(bad.length, 0, `${bad.length} จาก 10 ใบสร้างไม่สำเร็จ (status ${[...new Set(bad.map((r) => r.status))]})`)
})
tc({ id: 'REQ-15', ep: 'PATCH /requests/:id', title: 'แก้จำนวน เพิ่ม และลบรายการ', pri: 'สูง', pre: 'คำขอ pending มี P1 x 10', input: 'P1 = 0, P2 = 4', expect: 'เหลือ P2 x 4' }, async () => {
    const id = await newRequest()
    ok(await S.a.patch(`/requests/${id}`, { items: [{ product_id: S.p.P2, qty: 4 }, { product_id: S.p.P1, qty: 0 }], priority: 'urgent', note: 'แก้' }))
    const r = ok(await S.a.get(`/requests/${id}`))
    assert.deepEqual([r.items.map((i) => [i.productId, i.qtyRequested]), r.priority, r.note], [[[S.p.P2, 4]], 'urgent', 'แก้'])
})
tc({ id: 'REQ-16', ep: 'PATCH /requests/:id', title: 'ลบจนไม่เหลือรายการ', type: 'ค่าขอบ', expect: '400 และรายการเดิมยังอยู่' }, async () => {
    const id = await newRequest()
    ok(await S.a.patch(`/requests/${id}`, one(S.p.P1, 0)), 400)
    assert.equal(ok(await S.a.get(`/requests/${id}`)).items.length, 1)
})
tc({ id: 'REQ-17', ep: 'PATCH /requests/:id', title: 'แก้คำขอที่อนุมัติแล้ว / ของสาขาอื่น', type: 'สถานะ', pri: 'สูง', expect: '409, 403' }, async () => {
    ok(await S.a.patch(`/requests/${await approved()}`, one(S.p.P1, 1)), 409)
    ok(await S.b.patch(`/requests/${await newRequest()}`, one(S.p.P1, 1)), 403)
})
tc({ id: 'REQ-18', ep: 'PATCH /requests/:id', title: 'เพิ่มสินค้าที่ไม่มีจริง', type: 'ข้อมูลผิด', input: 'product_id 999999', expect: '400 (เหมือนตอนสร้าง)' }, async () => {
    ok(await S.a.patch(`/requests/${await newRequest()}`, one(999999, 1)), 400)
})
tc({ id: 'REQ-19', ep: 'POST /requests/:id/submit', title: 'ยืนยันร่างจากระบบ', pri: 'สูง', pre: 'มีร่างอัตโนมัติ', expect: '200 pending; กดซ้ำ = 409; สาขาอื่นกด = 403' }, async () => {
    const { id } = await newDraft()
    ok(await S.b.post(`/requests/${id}/submit`), 403)
    assert.equal(ok(await S.a.post(`/requests/${id}/submit`)).status, 'pending')
    ok(await S.a.post(`/requests/${id}/submit`), 409)
})
tc({ id: 'REQ-20', ep: 'งานเบื้องหลัง', title: 'ร่างที่เลยเวลาถูกส่งให้เอง ร่างที่ยังไม่ถึงเวลาไม่ถูกส่ง', pri: 'สูง', expect: 'draft → pending เฉพาะใบที่เลยเวลา' }, async () => {
    const { id } = await newDraft()
    await submitDueDrafts()
    assert.equal(await status('replenish_request', id), 'draft')
    await S.db('UPDATE replenish_request SET auto_submit_at = UTC_TIMESTAMP() - INTERVAL 1 MINUTE WHERE id = ?', [id])
    await submitDueDrafts()
    assert.equal(await status('replenish_request', id), 'pending')
})

const APP = 'POST /requests/:id/approve'
tc({ id: 'APR-01', ep: APP, title: 'อนุมัติเต็มจำนวน จองสต็อกคลัง', pri: 'สูง', input: 'ขอ 30', expect: 'approved, reserved +30, qty คลังไม่เปลี่ยน' }, async () => {
    const p = await newProduct()
    ok(await S.admin.post(`/requests/${await newRequest([[p, 30]])}/approve`))
    assert.deepEqual(await whStock(p), { qty: 1000, reserved: 30 })
})
tc({ id: 'APR-02', ep: APP, title: 'อนุมัติแบบลดจำนวน', pri: 'สูง', input: 'ขอ 30 อนุมัติ 12', expect: 'reserved +12, qtyApproved = 12' }, async () => {
    const p = await newProduct()
    const d = ok(await S.admin.post(`/requests/${await newRequest([[p, 30]])}/approve`, { items: [{ product_id: p, qty_approved: 12 }] }))
    assert.equal(d.items[0].qtyApproved, 12)
    assert.equal((await whStock(p)).reserved, 12)
})
tc({ id: 'APR-03', ep: APP, title: 'เท่ากับของที่มีพอดี และเกิน 1 ชิ้น', type: 'ค่าขอบ', pri: 'สูง', input: 'คลังมี 50: ขอ 50 / ขอ 51', expect: '200 / 409 พร้อม details.available = 50' }, async () => {
    ok(await S.admin.post(`/requests/${await newRequest([[await newProduct(1000, { wh: 50 }), 50]])}/approve`))
    const r = ok(await S.admin.post(`/requests/${await newRequest([[await newProduct(1000, { wh: 50 }), 51]])}/approve`), 409)
    assert.equal(r.details[0].available, 50)
})
tc({ id: 'APR-04', ep: APP, title: 'Admin สองคนอนุมัติคนละใบ แย่งของชุดเดียวกัน', type: 'ทำพร้อมกัน', pri: 'สูง', input: 'คลังมี 50, สองใบใบละ 40 พร้อมกัน', expect: 'ผ่านใบเดียว reserved = 40 (ไม่จองเกิน)' }, async () => {
    const p = await newProduct(1000, { wh: 50 })
    const ids = [await newRequest([[p, 40]]), await newRequest([[p, 40]], S.b)]
    const rs = await Promise.all(ids.map((i) => S.admin.post(`/requests/${i}/approve`)))
    assert.deepEqual(rs.map((r) => r.status).sort(), [200, 409])
    assert.equal((await whStock(p)).reserved, 40)
})
tc({ id: 'APR-05', ep: APP, title: 'กดอนุมัติใบเดิมพร้อมกัน 5 ครั้ง', type: 'ทำพร้อมกัน', pri: 'สูง', expect: 'สำเร็จครั้งเดียว จองครั้งเดียว' }, async () => {
    const p = await newProduct(), id = await newRequest([[p, 10]])
    const rs = await Promise.all(Array.from({ length: 5 }, () => S.admin.post(`/requests/${id}/approve`)))
    assert.equal(rs.filter((r) => r.status === 200).length, 1)
    assert.equal((await whStock(p)).reserved, 10)
})
tc({ id: 'APR-06', ep: APP, title: 'จำนวนที่อนุมัติผิด', type: 'ข้อมูลผิด', input: 'เกินที่ขอ, เป็น 0 ทั้งหมด, ติดลบ, สินค้านอกคำขอ', expect: '400 ทุกแบบ ไม่จองสต็อก' }, async () => {
    const p = await newProduct(), id = await newRequest([[p, 10]])
    for (const [pid, q] of [[p, 11], [p, 0], [p, -1], [S.p.P2, 1]]) ok(await S.admin.post(`/requests/${id}/approve`, { items: [{ product_id: pid, qty_approved: q }] }), 400)
    assert.equal((await whStock(p)).reserved, 0)
})
tc({ id: 'APR-07', ep: APP, title: 'อนุมัติร่าง / ที่อนุมัติแล้ว / ไม่มีจริง', type: 'สถานะ', expect: '409, 409, 404' }, async () => {
    ok(await S.admin.post(`/requests/${(await newDraft()).id}/approve`), 409)
    ok(await S.admin.post(`/requests/${await approved()}/approve`), 409)
    ok(await S.admin.post('/requests/999999/approve'), 404)
})
const REJ = 'POST /requests/:id/reject'
tc({ id: 'REJ-01', ep: REJ, title: 'ปฏิเสธพร้อมเหตุผล', pri: 'สูง', expect: 'rejected, note = เหตุผล, แจ้งสาขา; ไม่ใส่เหตุผล = 400; ปฏิเสธซ้ำ = 409' }, async () => {
    const id = await newRequest()
    ok(await S.admin.post(`/requests/${id}/reject`, { reason: '  ' }), 400)
    ok(await S.admin.post(`/requests/${id}/reject`, { reason: 'ของหมดคลัง' }))
    const r = ok(await S.a.get(`/requests/${id}`))
    assert.deepEqual([r.status, r.note], ['rejected', 'ของหมดคลัง'])
    assert.ok(ok(await S.a.get('/notifications')).items.some((n) => n.type === 'request_rejected' && n.message.includes('ของหมดคลัง')))
    ok(await S.admin.post(`/requests/${id}/reject`, { reason: 'x' }), 409)
})
tc({ id: 'REJ-02', ep: REJ, title: 'เหตุผลยาว 250 ตัวอักษร', type: 'ค่าขอบ', pri: 'สูง', expect: '200' }, async () => {
    ok(await S.admin.post(`/requests/${await newRequest()}/reject`, { reason: 'ก'.repeat(250) }))
})
const CAN = 'POST /requests/:id/cancel'
tc({ id: 'CAN-01', ep: CAN, title: 'สาขายกเลิกคำขอที่ยังไม่อนุมัติ', expect: '200 cancelled; ที่อนุมัติแล้ว = 409; ของสาขาอื่น = 403' }, async () => {
    const id = await newRequest()
    ok(await S.b.post(`/requests/${id}/cancel`), 403)
    assert.equal(ok(await S.a.post(`/requests/${id}/cancel`)).status, 'cancelled')
    ok(await S.a.post(`/requests/${await approved()}/cancel`), 409)
})
tc({ id: 'CAN-02', ep: CAN, title: 'Admin ยกเลิกคำขอที่อนุมัติแล้ว คืนยอดจอง', pri: 'สูง', expect: 'reserved กลับเป็น 0; ไม่ใส่เหตุผล = 400' }, async () => {
    const p = await newProduct(), id = await approved([[p, 20]])
    ok(await S.admin.post(`/requests/${id}/cancel`), 400)
    ok(await S.admin.post(`/requests/${id}/cancel`, { reason: 'จัดผิด' }))
    assert.deepEqual(await whStock(p), { qty: 1000, reserved: 0 })
})
tc({ id: 'CAN-03', ep: CAN, title: 'Admin ยกเลิกใบที่ pending / อยู่ในเที่ยว', type: 'สถานะ', expect: '409 ทั้งคู่' }, async () => {
    ok(await S.admin.post(`/requests/${await newRequest()}/cancel`, { reason: 'x' }), 409)
    ok(await S.admin.post(`/requests/${(await newTrip()).request}/cancel`, { reason: 'x' }), 409)
})
tc({ id: 'CAN-04', ep: CAN, title: 'เหตุผลยาว 250 ตัวอักษร', type: 'ค่าขอบ', pri: 'กลาง', expect: '200' }, async () => {
    ok(await S.admin.post(`/requests/${await approved()}/cancel`, { reason: 'ก'.repeat(250) }))
})
const RCV = 'POST /requests/:id/receive'
const count = (p, good, bad = 0) => ({ items: [{ product_id: p, qty_received: good, qty_damaged: bad }] })
tc({ id: 'RCV-01', ep: RCV, title: 'รับของครบ', pri: 'สูง', pre: 'รถถึงสาขาแล้ว ส่งมา 20', input: 'ดี 20', expect: 'สต็อก +20, received, เที่ยว completed, รถ available' }, async () => {
    const p = await newProduct(), t = await newTrip('arrived', { items: [[p, 20]] })
    const d = ok(await S.a.post(`/requests/${t.request}/receive`, count(p, 20)))
    assert.deepEqual([d.issues, d.tripCompleted], [[], true])
    assert.equal(await brStock(S.A, p), 1020)
    assert.deepEqual([await status('replenish_request', t.request), await status('trip', t.id), await status('vehicle', t.vehicle)], ['received', 'completed', 'available'])
})
tc({ id: 'RCV-02', ep: RCV, title: 'ของขาดและเสียหาย', pri: 'สูง', input: 'ส่ง 20: ดี 15 เสีย 2', expect: 'สต็อก +15, issues "ขาด 3 เสียหาย 2", แจ้ง Admin' }, async () => {
    const p = await newProduct(), t = await newTrip('arrived', { items: [[p, 20]] })
    const d = ok(await S.a.post(`/requests/${t.request}/receive`, count(p, 15, 2)))
    assert.match(d.issues[0], /ขาด 3 เสียหาย 2/)
    assert.equal(await brStock(S.A, p), 1015)
    assert.ok(ok(await S.admin.get('/notifications')).items.some((n) => n.type === 'receive_issue'))
})
tc({ id: 'RCV-03', ep: RCV, title: 'นับเกินที่ส่ง / ไม่ครบรายการ / ติดลบ', type: 'ข้อมูลผิด', pri: 'สูง', input: 'ดี 20 เสีย 1 จาก 20, items ว่าง, -1', expect: '400 สต็อกไม่เปลี่ยน' }, async () => {
    const p = await newProduct(), t = await newTrip('arrived', { items: [[p, 20]] })
    for (const b of [count(p, 20, 1), { items: [] }, {}, count(p, -1)]) ok(await S.a.post(`/requests/${t.request}/receive`, b), 400)
    assert.equal(await brStock(S.A, p), 1000)
})
tc({ id: 'RCV-04', ep: RCV, title: 'รถยังไม่ถึง / ยังไม่ออก / สาขาอื่นรับแทน', type: 'สถานะ', pri: 'สูง', expect: '409, 409, 403' }, async () => {
    const b = count(S.p.P1, 10)
    ok(await S.a.post(`/requests/${(await newTrip('on_route')).request}/receive`, b), 409)
    ok(await S.a.post(`/requests/${(await newTrip('accepted')).request}/receive`, b), 409)
    ok(await S.b.post(`/requests/${(await newTrip('arrived')).request}/receive`, b), 403)
})
tc({ id: 'RCV-05', ep: RCV, title: 'กดรับพร้อมกัน 5 ครั้ง', type: 'ทำพร้อมกัน', pri: 'สูง', expect: 'สำเร็จครั้งเดียว สต็อกเพิ่มครั้งเดียว' }, async () => {
    const p = await newProduct(), t = await newTrip('arrived', { items: [[p, 20]] })
    const rs = await Promise.all(Array.from({ length: 5 }, () => S.a.post(`/requests/${t.request}/receive`, count(p, 20))))
    assert.equal(rs.filter((r) => r.status === 200).length, 1)
    assert.equal(await brStock(S.A, p), 1020)
})
tc({ id: 'RCV-06', ep: RCV, title: 'ของขาดหลายรายการพร้อมกัน', type: 'ค่าขอบ', pri: 'สูง', pre: 'ส่งมา 10 สินค้า', input: 'ทั้ง 10 รายการขาด 1 เสียหาย 1', expect: '200 สาขาต้องปิดรับของได้' }, async () => {
    const ids = Object.entries(S.p).filter(([k]) => k.startsWith('L')).map(([, v]) => v)
    const t = await newTrip('arrived', { items: ids.map((i) => [i, 10]) })
    ok(await S.a.post(`/requests/${t.request}/receive`, { items: ids.map((i) => ({ product_id: i, qty_received: 8, qty_damaged: 1 })) }))
})
tc({ id: 'RCV-07', ep: RCV, title: 'items ไม่ใช่ array', type: 'ข้อมูลผิด', input: 'items: {} / items: [null]', expect: '400' }, async () => {
    const t = await newTrip('arrived')
    for (const items of [{}, [null]]) ok(await S.a.post(`/requests/${t.request}/receive`, { items }), 400)
})
tc({ id: 'RCV-08', ep: RCV, title: 'รายการที่อนุมัติ 0 ไม่ต้องนับ', type: 'ค่าขอบ', input: 'P อนุมัติ 5, Q อนุมัติ 0; นับเฉพาะ P', expect: '200' }, async () => {
    const p = await newProduct(), q = await newProduct(), id = await newRequest([[p, 5], [q, 5]])
    ok(await S.admin.post(`/requests/${id}/approve`, { items: [{ product_id: q, qty_approved: 0 }] }))
    await newTrip('arrived', { requests: [id] })
    ok(await S.a.post(`/requests/${id}/receive`, count(p, 5)))
})
