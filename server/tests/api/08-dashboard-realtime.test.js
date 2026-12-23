const { S, assert, client, suite, ok, uniq, newProduct, newRequest, newTrip } = require('../helper')
const tc = suite('แจ้งเตือน Dashboard และ real-time')
const sales = (b = S.A, q = '') => `/dashboard/branch/${b}/sales${q}`

tc({ id: 'NOT-01', ep: 'GET /notifications', title: 'แต่ละคนเห็นเฉพาะของตัวเอง', type: 'สิทธิ์', pri: 'สูง', expect: 'สาขาบีไม่เห็นของสาขาเอ, คนขับอื่นไม่เห็นงาน' }, async () => {
    const t = await newTrip()
    const sees = async (c, link) => ok(await c.get('/notifications')).items.some((n) => n.link === link)
    assert.deepEqual([await sees(S.a, `/branch/requests/${t.request}`), await sees(S.b, `/branch/requests/${t.request}`)], [true, false])
    assert.deepEqual([await sees(t.driver.api, `/driver/trips/${t.id}`), await sees(S.driver, `/driver/trips/${t.id}`)], [true, false])
})
tc({ id: 'NOT-02', ep: 'POST /notifications/:id/read', title: 'อ่านทีละรายการ', expect: 'unread ลด 1, อ่านของคนอื่น updated = 0' }, async () => {
    await newTrip()
    const x = ok(await S.a.get('/notifications')), n = x.items.find((i) => !i.readAt)
    assert.equal(ok(await S.b.post(`/notifications/${n.id}/read`)).updated, 0)
    assert.equal(ok(await S.a.post(`/notifications/${n.id}/read`)).updated, 1)
    assert.equal(ok(await S.a.get('/notifications')).unread, x.unread - 1)
})
tc({ id: 'NOT-03', ep: 'POST /notifications/read-all', title: 'อ่านทั้งหมด ไม่กระทบสาขาอื่น', expect: 'unread = 0 เฉพาะตัวเอง' }, async () => {
    await newRequest([[S.p.P1, 1]], S.b).then((id) => S.admin.post(`/requests/${id}/reject`, { reason: 'x' }))
    ok(await S.a.post('/notifications/read-all'))
    assert.equal(ok(await S.a.get('/notifications')).unread, 0)
    assert.ok(ok(await S.b.get('/notifications')).unread > 0)
})
tc({ id: 'NOT-04', ep: 'POST /notifications/:id/read', title: 'id ไม่ใช่ตัวเลข', type: 'ข้อมูลผิด', pri: 'ต่ำ', input: '/notifications/abc/read', expect: 'ไม่ใช่ 500' }, async () => {
    const r = await S.a.post('/notifications/abc/read')
    assert.ok(r.status < 500, `ได้ ${r.status}`)
})
tc({ id: 'NOT-05', ep: 'GET /notifications', title: 'ผู้บริหารได้สรุปประจำวันของเมื่อวาน ไม่ซ้ำเมื่อเรียกซ้ำ', pre: 'มียอดขายเมื่อวาน', expect: 'daily_summary 1 รายการต่อวัน' }, async () => {
    await S.db("INSERT INTO stock_movement (branch_id, product_id, `change`, reason, created_at) VALUES (?, ?, -5, 'sale', UTC_TIMESTAMP() - INTERVAL 1 DAY)", [S.A, S.p.P1])
    await Promise.all([S.exec.get('/notifications'), S.exec.get('/notifications')])
    const d = ok(await S.exec.get('/notifications')).items.filter((n) => n.type === 'daily_summary')
    assert.equal(d.length, 1)
    assert.match(d[0].message, /฿100/)
})

tc({ id: 'DSH-01', ep: 'GET /dashboard/overview', title: 'KPI ครบและช่วงวันถูกจำกัด', type: 'ค่าขอบ', input: 'days = 7, 0, -5, 1000, abc', expect: 'days ที่ใช้ = 7, 7, 1, 90, 7' }, async () => {
    const out = []
    for (const d of [7, 0, -5, 1000, 'abc']) out.push(ok(await S.exec.get(`/dashboard/overview?days=${d}`)).days)
    assert.deepEqual(out, [7, 7, 1, 90, 7])
})
tc({ id: 'DSH-02', ep: 'GET /dashboard/overview', title: 'ตัวเลขสาขาและคำขอรออนุมัติตรงกับฐานข้อมูล', pri: 'สูง', expect: 'branchCount = 2 (ไม่นับคลังและสาขาปิด), pendingRequests ตรง' }, async () => {
    await newRequest()
    const k = ok(await S.exec.get('/dashboard/overview')).kpi
    assert.equal(k.branchCount, 2)
    assert.equal(k.pendingRequests, (await S.one("SELECT COUNT(*) AS n FROM replenish_request WHERE status = 'pending'")).n)
})
tc({ id: 'DSH-03', ep: 'GET /dashboard/overview', title: 'ส่งตรงเวลาและส่งช้า', type: 'ค่าขอบ', pri: 'สูง', input: 'ถึงช้ากว่า ETA 14 นาที และ 16 นาที', expect: 'onTimePct = 50 (ยอมให้ช้าได้ 15 นาที)' }, async () => {
    await S.db('UPDATE trip_stop SET arrived_at = NULL')
    for (const m of [14, 16]) {
        const t = await newTrip('arrived')
        await S.db('UPDATE trip_stop SET eta = arrived_at - INTERVAL ? MINUTE WHERE trip_id = ?', [m, t.id])
    }
    assert.equal(ok(await S.exec.get('/dashboard/overview')).kpi.onTimePct, 50)
})
tc({ id: 'DSH-04', ep: 'GET /dashboard/branches', title: 'รายชื่อสาขารวมที่ปิด ไม่รวมคลัง', expect: '3 สาขา มีตัวเลขครบ' }, async () => {
    const d = ok(await S.exec.get('/dashboard/branches'))
    assert.deepEqual(d.map((b) => b.id).sort(), [S.A, S.B, S.C].sort())
    for (const k of ['outItems', 'lowItems', 'salesToday', 'sales7d', 'openRequests', 'waste7d']) assert.ok(k in d[0], k)
})
tc({ id: 'DSH-05', ep: 'GET /dashboard/branch/:id', title: 'ข้อมูลสาขา และของกำลังมา', pri: 'สูง', expect: '200 incoming ไม่ว่าง; สาขาอื่น 403' }, async () => {
    await newTrip('on_route')
    assert.ok(ok(await S.a.get(`/dashboard/branch/${S.A}`)).incoming.tripId)
    ok(await S.b.get(`/dashboard/branch/${S.A}`), 403)
})
tc({ id: 'DSH-06', ep: 'GET /dashboard/branch/:id', title: 'สาขาไม่มีจริง', type: 'ข้อมูลผิด', pri: 'ต่ำ', input: '/dashboard/branch/99999 และ /sales (Admin)', expect: '404' }, async () => {
    ok(await S.admin.get('/dashboard/branch/99999'), 404)
    ok(await S.admin.get('/dashboard/branch/99999/sales'), 404)
})
tc({ id: 'DSH-07', ep: 'GET /dashboard/branch/:id/sales', title: 'ยอดขายและจำนวนบิลวันนี้', pri: 'สูง', input: 'ขาย P3 (200 บาท) x 2', expect: 'revenue +400, units +2, bills +1' }, async () => {
    const x = ok(await S.a.get(sales())).today
    ok(await S.a.post(`/branches/${S.A}/sales`, { bill_id: uniq(), items: [{ product_id: S.p.P3, qty: 2 }] }), 201)
    const y = ok(await S.a.get(sales())).today
    assert.deepEqual([y.revenue - x.revenue, y.units - x.units, y.bills - x.bills], [400, 2, 1])
})
tc({ id: 'DSH-08', ep: 'GET /dashboard/branch/:id/sales', title: 'จำนวนวันของกราฟ', type: 'ค่าขอบ', input: 'days = 7, 14, 30, 99', expect: 'daily ยาว 7, 14, 30, 7' }, async () => {
    const out = []
    for (const d of [7, 14, 30, 99]) out.push(ok(await S.a.get(sales(S.A, `?days=${d}`))).daily.length)
    assert.deepEqual(out, [7, 14, 30, 7])
})
tc({ id: 'DSH-09', ep: 'GET /dashboard/branch/:id/sales', title: 'ของเสียรวมทั้งในสาขาและเสียหายตอนส่ง', pri: 'สูง', input: 'หมดอายุ 2 ชิ้น + เสียจากรถ 1 ชิ้น (ชิ้นละ 10)', expect: 'expired +20, transit +10' }, async () => {
    const x = ok(await S.a.get(sales())).waste.byKind
    const p = await newProduct()
    ok(await S.a.post(`/branches/${S.A}/waste`, { product_id: p, qty: 2, reason: 'expired' }), 201)
    const t = await newTrip('arrived', { items: [[p, 5]] })
    ok(await S.a.post(`/requests/${t.request}/receive`, { items: [{ product_id: p, qty_received: 4, qty_damaged: 1 }] }))
    const y = ok(await S.a.get(sales())).waste.byKind
    assert.deepEqual([y.expired.value - x.expired.value, y.transit.value - x.transit.value], [20, 10])
})
tc({ id: 'DSH-10', ep: 'GET /dashboard/branch/:id/sales', title: 'ดูยอดขายสาขาอื่น', type: 'สิทธิ์', pri: 'สูง', expect: '403' }, async () => {
    ok(await S.b.get(sales()), 403)
})

// Socket.io ผ่าน long-polling (ไม่ต้องติดตั้ง socket.io-client)
const connect = async (c) => {
    const eio = '/socket.io/?EIO=4&transport=polling'
    const { sid } = JSON.parse((await c.raw('GET', eio)).data.slice(1))
    await c.raw('POST', `${eio}&sid=${sid}`, { body: '40', headers: { 'Content-Type': 'text/plain' } })
    const hello = String((await c.raw('GET', `${eio}&sid=${sid}`)).data)
    const buf = []
    let on = true
    const loop = (async () => { while (on) { const r = await c.raw('GET', `${eio}&sid=${sid}`).catch(() => null); if (!r || r.status !== 200) break; buf.push(String(r.data)) } })()
    return { hello, buf, close: async () => { on = false; await c.raw('POST', `${eio}&sid=${sid}`, { body: '1', headers: { 'Content-Type': 'text/plain' } }).catch(() => {}); await loop } }
}
tc({ id: 'RT-01', ep: 'Socket.io', title: 'ไม่ล็อกอินเชื่อมต่อไม่ได้', type: 'ความปลอดภัย', pri: 'สูง', expect: 'connect_error: unauthorized' }, async () => {
    const s = await connect(client())
    await s.close()
    assert.match(s.hello, /^44.*unauthorized/)
})
tc({ id: 'RT-02', ep: 'Socket.io', title: 'พิกัดรถส่งถึงเฉพาะ Admin และสาขาปลายทาง', type: 'สิทธิ์', pri: 'สูง', pre: 'เที่ยวไปสาขาเอเท่านั้น', expect: 'Admin และสาขาเอได้ truck_location, สาขาบีไม่ได้' }, async () => {
    const t = await newTrip('on_route')
    const ss = await Promise.all([S.admin, S.a, S.b].map(connect))
    ok(await t.driver.api.post(`/trips/${t.id}/location`, { lat: 13.81, lng: 100.61 }), 201)
    await new Promise((r) => setTimeout(r, 300))
    await Promise.all(ss.map((s) => s.close()))
    assert.deepEqual(ss.map((s) => s.buf.join('').includes('truck_location')), [true, true, false])
})
tc({ id: 'RT-03', ep: 'Socket.io', title: 'งานที่ถูกยกเลิกกลางทางต้องไม่ส่งแจ้งเตือนออกไป', type: 'ค่าขอบ', pri: 'สูง', input: 'transaction ที่แจ้งเตือนแล้ว error / ที่สำเร็จ', expect: 'ได้รับเฉพาะรายการที่บันทึกสำเร็จ' }, async () => {
    const { transaction } = require('../../config/db')
    const { notify } = require('../../services/notify')
    const s = await connect(S.admin)
    await transaction(async (conn) => { await notify({ role: 'admin' }, 'test', 'GHOST', null, conn); throw new Error('ยกเลิก') }).catch(() => {})
    await transaction((conn) => notify({ role: 'admin' }, 'test', 'SAVED', null, conn))
    await new Promise((r) => setTimeout(r, 200))
    await s.close()
    const got = s.buf.join('')
    assert.deepEqual([got.includes('GHOST'), got.includes('SAVED')], [false, true])
})
tc({ id: 'MIG-01', ep: 'อัปเกรดฐานข้อมูล', title: 'ฐานข้อมูลเดิมเปลี่ยน primary key ของ pos_sale โดยข้อมูลไม่หาย', pri: 'สูง', pre: 'ตารางแบบเก่ามีบิลอยู่', expect: 'PK = branch_id, bill_id, บิลครบ, รันซ้ำได้' }, async () => {
    const { migrate } = require('../../services/migrate')
    await S.db('DROP TABLE pos_sale')
    await S.db(`CREATE TABLE pos_sale (bill_id VARCHAR(40) PRIMARY KEY, branch_id INT NOT NULL, total_items INT NOT NULL, sold_at DATETIME(3) NOT NULL,
        received_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), FOREIGN KEY (branch_id) REFERENCES branch(id)) ENGINE=InnoDB`)
    await S.db('INSERT INTO pos_sale (bill_id, branch_id, total_items, sold_at) VALUES (?, ?, 1, UTC_TIMESTAMP()), (?, ?, 1, UTC_TIMESTAMP())', ['OLD-1', S.A, 'OLD-2', S.B])
    await migrate()
    await migrate()
    const pk = await S.db("SELECT COLUMN_NAME AS c FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'pos_sale' AND CONSTRAINT_NAME = 'PRIMARY' ORDER BY ORDINAL_POSITION")
    assert.deepEqual(pk.map((x) => x.c), ['branch_id', 'bill_id'])
    assert.equal((await S.one('SELECT COUNT(*) AS n FROM pos_sale')).n, 2)
})
