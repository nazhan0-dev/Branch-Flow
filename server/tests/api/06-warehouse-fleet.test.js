const { S, PASS, assert, client, suite, ok, uniq, newProduct, newRequest, newTrip, newDriver, newVehicle, whStock, brStock, status } = require('../helper')
const tc = suite('คลัง รถ และคนขับ')

tc({ id: 'WH-01', ep: 'GET /warehouse/stock', title: 'คำนวณของคงเหลือและส่วนที่ขาด', pri: 'สูง', input: 'คลัง 50, รออนุมัติ 80', expect: 'available 50, requested 80, shortfall 30, belowReorder' }, async () => {
    const p = await newProduct(1000, { wh: 50 })
    await newRequest([[p, 80]])
    const r = ok(await S.admin.get('/warehouse/stock')).find((x) => x.productId === p)
    assert.deepEqual([r.available, Number(r.requested), r.shortfall, r.belowReorder], [50, 80, 30, true])
})
tc({ id: 'WH-02', ep: 'GET /warehouse/allocation/:productId', title: 'จัดสรรให้ใบด่วนก่อนจนของหมด', pri: 'สูง', input: 'คลัง 50: เอขอ 40 ปกติ, บีขอ 30 ด่วน', expect: 'บีได้ 30, เอได้ 20, เหลือ 0' }, async () => {
    const p = await newProduct(1000, { wh: 50 })
    await newRequest([[p, 40]])
    ok(await S.b.post('/requests', { items: [{ product_id: p, qty: 30 }], priority: 'urgent' }), 201)
    const d = ok(await S.admin.get(`/warehouse/allocation/${p}`))
    assert.deepEqual([d.plan.map((x) => [x.branchName, x.suggested]), d.leftover], [[['สาขาบี', 30], ['สาขาเอ', 20]], 0])
})
tc({ id: 'WH-03', ep: 'GET /warehouse/allocation/:productId', title: 'ความสำคัญเท่ากัน สาขาที่ของน้อยกว่าได้ก่อน', type: 'ค่าขอบ', expect: 'สาขาบี (เหลือ 1%) มาก่อนสาขาเอ (50%)' }, async () => {
    const p = await newProduct(1000, { wh: 50 })
    await S.db('UPDATE branch_stock SET qty = 20 WHERE product_id = ? AND branch_id = ?', [p, S.B])
    await newRequest([[p, 40]]); await newRequest([[p, 40]], S.b)
    assert.equal(ok(await S.admin.get(`/warehouse/allocation/${p}`)).plan[0].branchName, 'สาขาบี')
})
tc({ id: 'WH-04', ep: 'GET /warehouse/allocation/:productId', title: 'สินค้าไม่มีจริง / id ผิด', type: 'ข้อมูลผิด', expect: '404, 400' }, async () => {
    ok(await S.admin.get('/warehouse/allocation/999999'), 404)
    ok(await S.admin.get('/warehouse/allocation/abc'), 400)
})
tc({ id: 'WH-05', ep: 'POST /warehouse/receive', title: 'รับของเข้าคลัง', pri: 'สูง', input: 'qty 25', expect: '201 คลัง +25, movement purchase' }, async () => {
    const p = await newProduct()
    ok(await S.admin.post('/warehouse/receive', { product_id: p, qty: 25 }), 201)
    assert.equal((await whStock(p)).qty, 1025)
    assert.equal((await S.one("SELECT `change` FROM stock_movement WHERE product_id = ? AND reason = 'purchase'", [p])).change, 25)
})
tc({ id: 'WH-06', ep: 'POST /warehouse/receive', title: 'ข้อมูลผิด', type: 'ข้อมูลผิด', input: 'qty 0, -5, 1.5, 1000001; สินค้าไม่มีจริง', expect: '400 ทุกแบบ, 404' }, async () => {
    for (const qty of [0, -5, 1.5, 1000001]) ok(await S.admin.post('/warehouse/receive', { product_id: S.p.P1, qty }), 400)
    ok(await S.admin.post('/warehouse/receive', { product_id: 999999, qty: 1 }), 404)
})
const prod = (o = {}) => ({ sku: uniq('S').slice(0, 10), name: 'สินค้าใหม่', category: 'ขนม', unit: 'ชิ้น', weight_kg: 0.5, price: 20, qty: 100, reorder_point: 10, max_qty: 50, ...o })
tc({ id: 'WH-07', ep: 'POST /products', title: 'เพิ่มสินค้าใหม่', pri: 'สูง', expect: '201 มีสต็อกทุกสาขา (รวมสาขาปิด) ร่างล็อตแรกเฉพาะ 2 สาขาที่เปิด' }, async () => {
    const d = ok(await S.admin.post('/products', prod()), 201)
    assert.deepEqual([d.branches, d.drafted], [3, 2])
    assert.equal((await whStock(d.id)).qty, 100)
    assert.equal(await brStock(S.A, d.id), 0)
})
tc({ id: 'WH-08', ep: 'POST /products', title: 'SKU ซ้ำ', type: 'ข้อมูลผิด', pri: 'สูง', expect: '409' }, async () => {
    ok(await S.admin.post('/products', prod({ sku: 'P1' })), 409)
})
tc({ id: 'WH-09', ep: 'POST /products', title: 'ข้อมูลผิด', type: 'ข้อมูลผิด', input: 'sku ไทย/ยาว 11, ชื่อว่าง, น้ำหนัก 0, ราคา -1, max = จุดสั่ง, qty -1', expect: '400 ทุกแบบ' }, async () => {
    for (const o of [{ sku: 'กข' }, { sku: 'A'.repeat(11) }, { name: ' ' }, { weight_kg: 0 }, { price: -1 }, { price: '' }, { max_qty: 10 }, { qty: -1 }]) ok(await S.admin.post('/products', prod(o)), 400)
})

tc({ id: 'FLT-01', ep: 'GET /fleet/vehicles', title: 'รวมรถเลิกใช้ และแสดงงานปัจจุบัน', expect: 'มี OLD-1, trip.code ของรถที่มีงาน' }, async () => {
    const t = await newTrip(), d = ok(await S.admin.get('/fleet/vehicles'))
    assert.ok(d.some((v) => v.plate === 'OLD-1'))
    assert.equal(d.find((v) => v.id === t.vehicle).trip.id, t.id)
})
tc({ id: 'FLT-02', ep: 'POST /fleet/vehicles', title: 'เพิ่มรถ', input: 'ความจุ 100 และ 40000', type: 'ค่าขอบ', expect: '201; ทะเบียนซ้ำ = 409; 99 และ 40001 = 400' }, async () => {
    const f = (capacity_kg, plate = uniq('N')) => S.admin.post('/fleet/vehicles', { plate, type: 'รถ 4 ล้อ', capacity_kg })
    for (const c of [100, 40000]) ok(await f(c), 201)
    for (const c of [99, 40001, 'x']) ok(await f(c), 400)
    ok(await f(1000, 'BIG-1'), 409)
    ok(await f(1000, ''), 400)
})
tc({ id: 'FLT-03', ep: 'PATCH /fleet/vehicles/:id', title: 'เปลี่ยนสถานะ และเลิกใช้แล้วถอดจากรถประจำ', pri: 'สูง', expect: '200, default_vehicle_id = NULL' }, async () => {
    const v = await newVehicle(), d = await newDriver()
    ok(await S.admin.patch(`/fleet/drivers/${d.id}`, { default_vehicle_id: v }))
    ok(await S.admin.patch(`/fleet/vehicles/${v}`, { status: 'retired' }))
    assert.equal((await S.one('SELECT default_vehicle_id AS v FROM user WHERE id = ?', [d.id])).v, null)
})
tc({ id: 'FLT-04', ep: 'PATCH /fleet/vehicles/:id', title: 'รถมีงาน / สถานะผิด / ไม่มีจริง', type: 'สถานะ', pri: 'สูง', expect: '409, 400, 404' }, async () => {
    ok(await S.admin.patch(`/fleet/vehicles/${(await newTrip()).vehicle}`, { status: 'maintenance' }), 409)
    ok(await S.admin.patch(`/fleet/vehicles/${await newVehicle()}`, { status: 'in_use' }), 400)
    ok(await S.admin.patch('/fleet/vehicles/99999', { status: 'available' }), 404)
})
tc({ id: 'FLT-05', ep: 'GET /fleet/drivers', title: 'รวมบัญชีที่ปิด ไม่มี password', expect: '200 enabled เป็น true/false' }, async () => {
    const d = ok(await S.admin.get('/fleet/drivers'))
    assert.equal(d.find((x) => x.id === S.u.off).enabled, false)
    assert.ok(!('password' in d[0]))
})
const drv = (o = {}) => ({ name: 'คนขับใหม่', email: `${uniq('n')}@T.test`, password: PASS, phone: '081-234-5678', ...o })
tc({ id: 'FLT-06', ep: 'POST /fleet/drivers', title: 'เพิ่มคนขับแล้วล็อกอินได้', pri: 'สูง', expect: '201, อีเมลเก็บเป็นตัวเล็ก, รหัสเก็บเป็น hash' }, async () => {
    const d = ok(await S.admin.post('/fleet/drivers', drv()), 201)
    assert.equal(d.email, d.email.toLowerCase())
    assert.match((await S.one('SELECT password FROM user WHERE id = ?', [d.id])).password, /^\$2/)
    ok(await client().login(d.email))
})
tc({ id: 'FLT-07', ep: 'POST /fleet/drivers', title: 'ข้อมูลผิด', type: 'ข้อมูลผิด', input: 'อีเมลผิด/ซ้ำ, รหัส 7 ตัว, เบอร์ผิด, ชื่อ 1 ตัว, รถเลิกใช้/ไม่มีจริง', expect: '400 ทุกแบบ, อีเมลซ้ำ 409' }, async () => {
    for (const o of [{ email: 'abc' }, { password: '1234567' }, { phone: 'abc' }, { name: 'ก' }, { default_vehicle_id: S.v['OLD-1'] }, { default_vehicle_id: 99999 }]) ok(await S.admin.post('/fleet/drivers', drv(o)), 400)
    ok(await S.admin.post('/fleet/drivers', drv({ email: 'DRIVER@t.test' })), 409)
})
tc({ id: 'FLT-08', ep: 'POST /fleet/drivers', title: 'รหัสผ่านภาษาไทยยาวเกิน 72 ไบต์', type: 'ความปลอดภัย', pri: 'กลาง', input: '"ก" x 24 + "ลับ1" (81 ไบต์) แล้วล็อกอินด้วยส่วนท้ายผิด', expect: 'ปฏิเสธตอนตั้งรหัส (400) หรือล็อกอินผิดต้อง 401' }, async () => {
    const head = 'ก'.repeat(24)
    const r = await S.admin.post('/fleet/drivers', drv({ password: `${head}ลับ1` }))
    if (r.status === 400) return
    assert.equal((await client().login(ok(r, 201).email, `${head}ผิด9`)).status, 401, 'ล็อกอินได้ด้วยรหัสที่ท้ายไม่ตรง')
})
tc({ id: 'FLT-09', ep: 'PATCH /fleet/drivers/:id', title: 'ปิดบัญชีคนขับ session เดิมใช้ไม่ได้ทันที', type: 'ความปลอดภัย', pri: 'สูง', expect: '200 แล้วคนขับเรียก API ได้ 401; มีงานค้าง = 409' }, async () => {
    const d = await newDriver()
    ok(await S.admin.patch(`/fleet/drivers/${d.id}`, { enabled: false }))
    ok(await d.api.get('/trips'), 401)
    ok(await S.admin.patch(`/fleet/drivers/${(await newTrip()).driver.id}`, { enabled: false }), 409)
})
tc({ id: 'FLT-10', ep: 'PATCH /fleet/drivers/:id', title: 'enabled ไม่ใช่ boolean', type: 'ข้อมูลผิด', pri: 'กลาง', input: 'enabled: "true" หรือ 1', expect: '400 (ไม่ใช่ปิดบัญชีให้)' }, async () => {
    const d = await newDriver()
    const r = await S.admin.patch(`/fleet/drivers/${d.id}`, { enabled: 'true' })
    const on = (await S.one('SELECT enabled FROM user WHERE id = ?', [d.id])).enabled
    assert.equal(r.status, 400, `ได้ ${r.status} และบัญชี enabled = ${on}`)
})
tc({ id: 'FLT-11', ep: 'POST /fleet/drivers/:id/password', title: 'ตั้งรหัสใหม่ เตะ session เก่า', type: 'ความปลอดภัย', pri: 'สูง', expect: 'session เก่า 401, รหัสเก่า 401, รหัสใหม่ 200' }, async () => {
    const d = await newDriver()
    await new Promise((r) => setTimeout(r, 1100)) // token นับเป็นวินาที
    ok(await S.admin.post(`/fleet/drivers/${d.id}/password`, { password: 'NewPass@99' }))
    ok(await d.api.get('/trips'), 401)
    ok(await client().login(d.email), 401)
    ok(await client().login(d.email, 'NewPass@99'))
})
tc({ id: 'FLT-12', ep: 'POST /fleet/drivers/:id/password', title: 'ใช้กับบัญชีที่ไม่ใช่คนขับ / รหัสสั้น', type: 'ความปลอดภัย', pri: 'สูง', input: 'id ของ Admin', expect: '404, 400' }, async () => {
    ok(await S.admin.post(`/fleet/drivers/${S.u.admin}/password`, { password: 'NewPass@99' }), 404)
    ok(await S.admin.post(`/fleet/drivers/${S.u.driver}/password`, { password: 'short' }), 400)
})
