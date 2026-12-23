const { S, assert, suite, ok, newProduct, newRequest, approved, newTrip, newDriver, newVehicle, whStock, status } = require('../helper')
const tc = suite('เที่ยวส่ง')
const T = 'POST /trips'
const make = async (o = {}) => S.admin.post('/trips', { driver_id: o.driver ?? (await newDriver()).id, vehicle_id: o.vehicle ?? await newVehicle(), request_ids: o.requests ?? [await approved()] })

tc({ id: 'TRP-01', ep: 'GET /vehicles', title: 'ไม่แสดงรถเลิกใช้ และบอกว่ารถติดงาน', expect: 'ไม่มี OLD-1, รถในเที่ยว busy = 1' }, async () => {
    const t = await newTrip()
    const d = ok(await S.admin.get('/vehicles'))
    assert.ok(!d.some((v) => v.plate === 'OLD-1'))
    assert.equal(d.find((v) => v.id === t.vehicle).busy, 1)
})
tc({ id: 'TRP-02', ep: 'GET /drivers', title: 'ไม่แสดงคนขับที่ปิดบัญชี และนับงานค้าง', expect: 'ไม่มีบัญชีที่ปิด, queued = 1' }, async () => {
    const t = await newTrip()
    const d = ok(await S.admin.get('/drivers'))
    assert.ok(!d.some((x) => x.id === S.u.off))
    assert.equal(Number(d.find((x) => x.id === t.driver.id).queued), 1)
})
tc({ id: 'TRP-03', ep: T, title: 'จัดเที่ยวหลายสาขา', pri: 'สูง', input: 'คำขอสาขาเอ + สาขาบี', expect: '201 code TR-…, seq ตามลำดับที่ส่งมา, แจ้งคนขับ' }, async () => {
    const reqs = [await approved([[S.p.P1, 1]], S.b), await approved()]
    const driver = await newDriver()
    const d = ok(await make({ requests: reqs, driver: driver.id }), 201)
    assert.match(d.code, /^TR-\d{4,}$/)
    assert.deepEqual((await S.db('SELECT request_id FROM trip_stop WHERE trip_id = ? ORDER BY seq', [d.id])).map((r) => r.request_id), reqs)
    assert.ok(ok(await driver.api.get('/notifications')).items.some((n) => n.type === 'trip_assigned'))
})
tc({ id: 'TRP-04', ep: T, title: 'น้ำหนักเท่าความจุพอดี และเกิน 1 กก.', type: 'ค่าขอบ', pri: 'สูง', input: 'รถ 100 กก.: ของ 100 กก. / 101 กก.', expect: '201 / 409' }, async () => {
    const p = await newProduct() // 1 กก./หน่วย
    ok(await make({ vehicle: await newVehicle(100), requests: [await approved([[p, 100]])] }), 201)
    ok(await make({ vehicle: await newVehicle(100), requests: [await approved([[p, 101]])] }), 409)
})
tc({ id: 'TRP-05', ep: T, title: 'รถ / คนขับ / คำขอ ใช้ไม่ได้', type: 'ข้อมูลผิด', pri: 'สูง', input: 'รถส่งซ่อม, เลิกใช้, ไม่มีจริง; คนขับปิดบัญชี, เป็น Admin; คำขอว่าง, ซ้ำ, ไม่มีจริง', expect: '400 ทุกแบบ' }, async () => {
    const r = await approved()
    for (const o of [{ vehicle: S.v['FIX-1'] }, { vehicle: S.v['OLD-1'] }, { vehicle: 99999 }, { driver: S.u.off }, { driver: S.u.admin }]) ok(await make({ requests: [r], ...o }), 400)
    for (const requests of [[], [r, r], [999999], 'x']) ok(await make({ requests }), 400)
})
tc({ id: 'TRP-06', ep: T, title: 'คำขอยังไม่อนุมัติ / อยู่ในเที่ยวอื่น / รถติดงาน', type: 'สถานะ', pri: 'สูง', expect: '409 ทุกแบบ' }, async () => {
    const t = await newTrip()
    ok(await make({ requests: [await newRequest()] }), 409)
    ok(await make({ requests: [t.request] }), 409)
    ok(await make({ vehicle: t.vehicle }), 409)
})
tc({ id: 'TRP-07', ep: T, title: 'Admin สองคนจัดรถคันเดียวกันพร้อมกัน', type: 'ทำพร้อมกัน', pri: 'สูง', expect: 'สำเร็จเที่ยวเดียว ไม่มี 500' }, async () => {
    const vehicle = await newVehicle(), a = await approved(), b = await approved()
    const d1 = (await newDriver()).id, d2 = (await newDriver()).id
    const rs = await Promise.all([make({ vehicle, requests: [a], driver: d1 }), make({ vehicle, requests: [b], driver: d2 })])
    assert.deepEqual(rs.map((r) => r.status).sort(), [201, 409])
})
tc({ id: 'TRP-08', ep: T, title: 'คำขอเดียวกันถูกจัดสองเที่ยวพร้อมกัน', type: 'ทำพร้อมกัน', pri: 'สูง', expect: 'อยู่ในเที่ยวเดียว อีกรายการ 409 (ไม่ใช่ 500)' }, async () => {
    const r = await approved()
    const o = [{ vehicle: await newVehicle(), driver: (await newDriver()).id }, { vehicle: await newVehicle(), driver: (await newDriver()).id }]
    const rs = await Promise.all(o.map((x) => make({ ...x, requests: [r] })))
    assert.deepEqual(rs.map((x) => x.status).sort(), [201, 409])
})
tc({ id: 'TRP-09', ep: T, title: 'จัดเที่ยวพร้อมกัน 6 เที่ยว (คนละรถ คนละคำขอ)', type: 'ทำพร้อมกัน', pri: 'กลาง', expect: '201 ทั้งหมด' }, async () => {
    const o = []
    for (let i = 0; i < 6; i++) o.push({ vehicle: await newVehicle(), driver: (await newDriver()).id, requests: [await approved()] })
    const rs = await Promise.all(o.map(make))
    const bad = rs.filter((r) => r.status !== 201)
    assert.equal(bad.length, 0, `${bad.length} จาก 6 เที่ยวสร้างไม่สำเร็จ (status ${[...new Set(bad.map((r) => r.status))]})`)
})
tc({ id: 'TRP-10', ep: 'GET /trips', title: 'คนขับเห็นเฉพาะงานตัวเอง สาขาเห็นเฉพาะเที่ยวที่มาสาขา', type: 'สิทธิ์', pri: 'สูง', expect: 'คนขับอื่นและสาขาบีไม่เห็นเที่ยวนี้' }, async () => {
    const t = await newTrip()
    const sees = async (c) => ok(await c.get('/trips')).some((x) => x.id === t.id)
    assert.deepEqual([await sees(t.driver.api), await sees(S.driver), await sees(S.a), await sees(S.b)], [true, false, true, false])
})
tc({ id: 'TRP-11', ep: 'GET /trips', title: '?active=1 ไม่รวมเที่ยวที่จบหรือยกเลิก', input: '?active=1', expect: 'มีเฉพาะ assigned / accepted / on_route' }, async () => {
    const t = await newTrip()
    ok(await S.admin.post(`/trips/${t.id}/cancel`, { reason: 'x' }))
    const d = ok(await S.admin.get('/trips?active=1'))
    assert.ok(d.length && d.every((x) => ['assigned', 'accepted', 'on_route'].includes(x.status)))
})
tc({ id: 'TRP-12', ep: 'GET /trips/:id', title: 'สาขาเห็นเฉพาะจุดของตัวเองในเที่ยวหลายสาขา', type: 'สิทธิ์', pri: 'สูง', expect: 'stops 1 จุด, stopCount 2, progress ไม่มีชื่อสาขาอื่น' }, async () => {
    const t = await newTrip('assigned', { requests: [await approved(), await approved([[S.p.P1, 1]], S.b)] })
    const d = ok(await S.a.get(`/trips/${t.id}`))
    assert.deepEqual([d.stops.length, d.stopCount, d.stops[0].branchId], [1, 2, S.A])
    assert.ok(!JSON.stringify(d).includes('สาขาบี'))
})
tc({ id: 'TRP-13', ep: 'GET /trips/:id', title: 'คนขับอื่น / สาขาอื่น / ไม่มีจริง', type: 'สิทธิ์', pri: 'สูง', expect: '403, 403, 404' }, async () => {
    const t = await newTrip()
    ok(await S.driver.get(`/trips/${t.id}`), 403)
    ok(await S.b.get(`/trips/${t.id}`), 403)
    ok(await S.admin.get('/trips/999999'), 404)
})
tc({ id: 'TRP-14', ep: 'GET /trips/:id', title: 'id ไม่ใช่ตัวเลข', type: 'ข้อมูลผิด', input: '/trips/abc', expect: '400 หรือ 404 ไม่ใช่ 500' }, async () => {
    const r = await S.admin.get('/trips/abc')
    assert.ok([400, 404].includes(r.status), `ได้ ${r.status}`)
})
tc({ id: 'TRP-15', ep: 'POST /trips/:id/cancel', title: 'ยกเลิกเที่ยวที่ยังไม่ออก', pri: 'สูง', expect: 'cancelled, คำขอกลับเป็น approved, ยอดจองยังอยู่, จัดเที่ยวใหม่ได้' }, async () => {
    const p = await newProduct(), t = await newTrip('accepted', { items: [[p, 9]] })
    ok(await S.admin.post(`/trips/${t.id}/cancel`), 400)
    ok(await S.admin.post(`/trips/${t.id}/cancel`, { reason: 'จัดผิดคน' }))
    assert.deepEqual([await status('trip', t.id), await status('replenish_request', t.request), (await whStock(p)).reserved], ['cancelled', 'approved', 9])
    ok(await make({ requests: [t.request], vehicle: t.vehicle }), 201)
})
tc({ id: 'TRP-16', ep: 'POST /trips/:id/cancel', title: 'ยกเลิกหลังรถออก / ยกเลิกซ้ำ', type: 'สถานะ', pri: 'สูง', expect: '409 ทั้งคู่' }, async () => {
    ok(await S.admin.post(`/trips/${(await newTrip('on_route')).id}/cancel`, { reason: 'x' }), 409)
    const t = await newTrip()
    ok(await S.admin.post(`/trips/${t.id}/cancel`, { reason: 'x' }))
    ok(await S.admin.post(`/trips/${t.id}/cancel`, { reason: 'x' }), 409)
})
tc({ id: 'TRP-17', ep: 'POST /trips/:id/accept', title: 'รับงาน', pri: 'สูง', expect: '200 accepted; ซ้ำ = 409; คนขับอื่น = 403' }, async () => {
    const t = await newTrip()
    ok(await S.driver.post(`/trips/${t.id}/accept`), 403)
    assert.equal(ok(await t.driver.api.post(`/trips/${t.id}/accept`)).status, 'accepted')
    ok(await t.driver.api.post(`/trips/${t.id}/accept`), 409)
})
const ST = 'POST /trips/:id/start'
tc({ id: 'TRP-18', ep: ST, title: 'ออกเดินทาง ตัดสต็อกคลังและปลดยอดจอง', pri: 'สูง', input: 'ของ 30 คลังมี 1000', expect: 'qty 970 reserved 0, คำขอ in_transit, รถ in_use, มี ETA, movement dispatch -30' }, async () => {
    const p = await newProduct(), t = await newTrip('on_route', { items: [[p, 30]] })
    assert.deepEqual(await whStock(p), { qty: 970, reserved: 0 })
    assert.deepEqual([await status('replenish_request', t.request), await status('vehicle', t.vehicle), await status('trip', t.id)], ['in_transit', 'in_use', 'on_route'])
    assert.ok((await S.one('SELECT eta FROM trip_stop WHERE trip_id = ?', [t.id])).eta > new Date())
    assert.equal((await S.one("SELECT `change` FROM stock_movement WHERE product_id = ? AND reason = 'dispatch'", [p])).change, -30)
})
tc({ id: 'TRP-19', ep: ST, title: 'ยังไม่รับงาน / ออกซ้ำ / มีเที่ยวอื่นค้าง', type: 'สถานะ', pri: 'สูง', expect: '409 ทุกแบบ' }, async () => {
    const x = await newTrip()
    ok(await x.driver.api.post(`/trips/${x.id}/start`), 409)
    const y = await newTrip('on_route')
    ok(await y.driver.api.post(`/trips/${y.id}/start`), 409)
    const second = ok(await make({ driver: y.driver.id }), 201).id
    ok(await y.driver.api.post(`/trips/${second}/accept`))
    ok(await y.driver.api.post(`/trips/${second}/start`), 409)
})
tc({ id: 'TRP-20', ep: ST, title: 'กดออกเดินทางพร้อมกัน 5 ครั้ง', type: 'ทำพร้อมกัน', pri: 'สูง', expect: 'ตัดสต็อกครั้งเดียว' }, async () => {
    const p = await newProduct(), t = await newTrip('accepted', { items: [[p, 30]] })
    const rs = await Promise.all(Array.from({ length: 5 }, () => t.driver.api.post(`/trips/${t.id}/start`)))
    assert.equal(rs.filter((r) => r.status === 200).length, 1)
    assert.deepEqual(await whStock(p), { qty: 970, reserved: 0 })
})
const LOC = 'POST /trips/:id/location'
tc({ id: 'TRP-21', ep: LOC, title: 'ส่งพิกัด แล้วสาขาเห็นตำแหน่งล่าสุด', pri: 'สูง', input: '13.8, 100.6, speed 40', expect: '201, lastLocation ตรง' }, async () => {
    const t = await newTrip('on_route')
    ok(await t.driver.api.post(`/trips/${t.id}/location`, { lat: 13.8, lng: 100.6, speed: 40 }), 201)
    assert.equal(ok(await S.a.get(`/trips/${t.id}`)).lastLocation.lat, 13.8)
})
tc({ id: 'TRP-22', ep: LOC, title: 'พิกัดเกินช่วง / ไม่ส่ง / ยังไม่ออกรถ / คนขับอื่น', type: 'ข้อมูลผิด', expect: '400, 400, 409, 403' }, async () => {
    const t = await newTrip('on_route'), g = { lat: 13.8, lng: 100.6 }
    for (const b of [{ lat: 91, lng: 0 }, { lat: 0, lng: 181 }, {}, { lat: 'x', lng: 1 }]) ok(await t.driver.api.post(`/trips/${t.id}/location`, b), 400)
    ok(await S.driver.post(`/trips/${t.id}/location`, g), 403)
    const u = await newTrip('accepted')
    ok(await u.driver.api.post(`/trips/${u.id}/location`, g), 409)
})
tc({ id: 'TRP-23', ep: LOC, title: 'lat / lng เป็น null', type: 'ข้อมูลผิด', pri: 'กลาง', input: '{ lat: null, lng: null }', expect: '400 (ไม่ใช่บันทึกเป็น 0,0 กลางมหาสมุทร)' }, async () => {
    const t = await newTrip('on_route')
    ok(await t.driver.api.post(`/trips/${t.id}/location`, { lat: null, lng: null }), 400)
})
tc({ id: 'TRP-24', ep: LOC, title: 'speed ใหญ่เกินคอลัมน์', type: 'ค่าขอบ', pri: 'ต่ำ', input: 'speed: 99999', expect: '201 รับพิกัด แต่ speed = null' }, async () => {
    const t = await newTrip('on_route')
    ok(await t.driver.api.post(`/trips/${t.id}/location`, { lat: 13.8, lng: 100.6, speed: 99999 }), 201)
    assert.equal(ok(await S.admin.get(`/trips/${t.id}`)).lastLocation.speed, null)
})
const ARR = 'POST /trips/:id/stops/:stopId/arrive'
tc({ id: 'TRP-25', ep: ARR, title: 'กดถึงสาขา', pri: 'สูง', expect: '200 arrived แจ้งสาขา; ซ้ำ = 409; คนขับอื่น = 403' }, async () => {
    const t = await newTrip('on_route'), url = `/trips/${t.id}/stops/${t.stops[0]}/arrive`
    ok(await S.driver.post(url), 403)
    ok(await t.driver.api.post(url))
    ok(await t.driver.api.post(url), 409)
    assert.ok(ok(await S.a.get('/notifications')).items.some((n) => n.link === `/branch/receive/${t.request}`))
})
tc({ id: 'TRP-26', ep: ARR, title: 'ยังไม่ออกรถ / จุดของเที่ยวอื่น', type: 'สถานะ', pri: 'สูง', expect: '409, 404' }, async () => {
    const x = await newTrip('accepted'), y = await newTrip('on_route')
    ok(await x.driver.api.post(`/trips/${x.id}/stops/${x.stops[0]}/arrive`), 409)
    ok(await y.driver.api.post(`/trips/${y.id}/stops/${x.stops[0]}/arrive`), 404)
})
tc({ id: 'TRP-27', ep: ARR, title: 'proof_url ยาวเกิน / เป็น object', type: 'ข้อมูลผิด', pri: 'กลาง', input: '300 ตัวอักษร / {"x":1}', expect: '400 ไม่ใช่ 500' }, async () => {
    const t = await newTrip('on_route')
    for (const proof_url of ['x'.repeat(300), { x: 1 }]) ok(await t.driver.api.post(`/trips/${t.id}/stops/${t.stops[0]}/arrive`, { proof_url }), 400)
})
tc({ id: 'TRP-28', ep: 'Flow หลายจุด', title: 'เที่ยว 2 สาขา ปิดเมื่อรับครบทุกจุดเท่านั้น', pri: 'สูง', expect: 'รับจุดแรก tripCompleted = false, จุดสอง = true' }, async () => {
    const t = await newTrip('arrived', { requests: [await approved(), await approved([[S.p.P1, 3]], S.b)] })
    const rcv = (who, id, q) => who.post(`/requests/${id}/receive`, { items: [{ product_id: S.p.P1, qty_received: q }] })
    assert.equal(ok(await rcv(S.a, t.requests[0], 10)).tripCompleted, false)
    assert.equal(await status('trip', t.id), 'on_route')
    assert.equal(ok(await rcv(S.b, t.requests[1], 3)).tripCompleted, true)
    assert.equal(await status('vehicle', t.vehicle), 'available')
})
