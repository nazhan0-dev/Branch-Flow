const { S, assert, suite, ok, uniq, newProduct, newRequest, brStock } = require('../helper')
const tc = suite('สต็อกสาขาและ POS')
const SALES = 'POST /branches/:id/sales', COUNT = 'POST /branches/:id/stock-count', WASTE = 'POST /branches/:id/waste'
const POS = { 'X-POS-Key': 'pos-test-key' }
const sell = (items, { who = S.a, branch = S.A, bill = uniq('BILL'), h, ...rest } = {}) =>
    who.post(`/branches/${branch}/sales`, { bill_id: bill, items: items.map(([product_id, qty]) => ({ product_id, qty })), ...rest }, h)
const openReqs = (pid, branch = S.A) => S.db("SELECT r.* FROM replenish_request r JOIN request_item ri ON ri.request_id = r.id WHERE ri.product_id = ? AND r.branch_id = ? AND r.status IN ('draft','pending','approved','in_transit')", [pid, branch])

tc({ id: 'BR-01', ep: 'GET /products', title: 'รายการสินค้าครบทุกฟิลด์', expect: '200, มี id sku name category unit weightKg price' }, async () => {
    const d = ok(await S.a.get('/products'))
    for (const k of ['id', 'sku', 'name', 'category', 'unit', 'weightKg', 'price']) assert.ok(k in d[0], `ไม่มี ${k}`)
})
tc({ id: 'BR-02', ep: 'GET /branches', title: 'สาขาเห็นเฉพาะสาขาตัวเอง', type: 'สิทธิ์', pri: 'สูง', expect: '200 แถวเดียว id = สาขาเอ' }, async () => {
    assert.deepEqual(ok(await S.a.get('/branches')).map((b) => b.id), [S.A])
})
tc({ id: 'BR-03', ep: 'GET /branches', title: 'ปกติไม่แสดงสาขาที่ปิด, ?all=1 แสดงเฉพาะ Admin', input: '?all=1', expect: 'Admin เห็นสาขาปิด ผู้บริหารไม่เห็น' }, async () => {
    const has = (d) => d.some((b) => b.id === S.C)
    assert.equal(has(ok(await S.admin.get('/branches'))), false)
    assert.equal(has(ok(await S.admin.get('/branches?all=1'))), true)
    assert.equal(has(ok(await S.exec.get('/branches?all=1'))), false)
})
tc({ id: 'BR-04', ep: 'GET /branches/:id/stock', title: 'สถานะ out / low / ok ตรงเกณฑ์', type: 'ค่าขอบ', pri: 'สูง', input: 'qty 0, 10 (= จุดสั่ง), 11', expect: 'out, low, ok' }, async () => {
    const ids = [await newProduct(0), await newProduct(10), await newProduct(11)]
    const d = ok(await S.a.get(`/branches/${S.A}/stock`))
    assert.deepEqual(ids.map((i) => d.find((x) => x.productId === i).status), ['out', 'low', 'ok'])
})
tc({ id: 'BR-05', ep: 'GET /branches/:id/stock', title: 'สาขาดูสต็อกสาขาอื่น', type: 'สิทธิ์', pri: 'สูง', expect: '403' }, async () => {
    ok(await S.a.get(`/branches/${S.B}/stock`), 403)
})
tc({ id: 'BR-06', ep: 'GET /branches/:id/stock', title: 'แสดงยอดที่ขอไว้และของกำลังมา', expect: 'pending → requested = 7, approved → incoming = 7' }, async () => {
    const p = await newProduct()
    const id = await newRequest([[p, 7]])
    const row = async () => ok(await S.a.get(`/branches/${S.A}/stock`)).find((x) => x.productId === p)
    assert.equal((await row()).requested, 7)
    ok(await S.admin.post(`/requests/${id}/approve`))
    assert.equal((await row()).incoming, 7)
})
tc({ id: 'BR-07', ep: 'GET /branches/:id/stock', title: 'id ไม่ใช่ตัวเลข', type: 'ข้อมูลผิด', input: '/branches/abc/stock (Admin)', expect: '400 หรือ 404 ไม่ใช่ 500' }, async () => {
    const r = await S.admin.get('/branches/abc/stock')
    assert.ok([400, 404].includes(r.status), `ได้ ${r.status}`)
})
tc({ id: 'BR-08', ep: 'GET /branches/:id/stock', title: 'สาขาไม่มีจริง', type: 'ข้อมูลผิด', input: '/branches/99999/stock (Admin)', expect: '404' }, async () => {
    ok(await S.admin.get('/branches/99999/stock'), 404)
})

tc({ id: 'POS-01', ep: SALES, title: 'ขายด้วย X-POS-Key ตัดสต็อกและบันทึกประวัติ', pri: 'สูง', input: 'P1 x 3, header X-POS-Key', expect: '201, สต็อก -3, stock_movement reason = sale' }, async () => {
    const p = await newProduct(100), bill = uniq('BILL')
    ok(await sell([[p, 3]], { who: S.anon, h: POS, bill }), 201)
    assert.equal(await brStock(S.A, p), 97)
    assert.equal((await S.one('SELECT `change` FROM stock_movement WHERE note = ?', [bill])).change, -3)
})
tc({ id: 'POS-02', ep: SALES, title: 'POS key ผิดหรือว่าง', type: 'ความปลอดภัย', pri: 'สูง', expect: '401' }, async () => {
    for (const k of ['wrong', '']) ok(await sell([[S.p.P1, 1]], { who: S.anon, h: { 'X-POS-Key': k } }), 401)
})
tc({ id: 'POS-03', ep: SALES, title: 'พนักงานขายให้สาขาอื่น', type: 'สิทธิ์', pri: 'สูง', expect: '403' }, async () => {
    ok(await sell([[S.p.P1, 1]], { branch: S.B }), 403)
})
tc({ id: 'POS-04', ep: SALES, title: 'ส่งบิลเดิมซ้ำ', type: 'ปกติ', pri: 'สูง', pre: 'บิลนี้บันทึกแล้ว', expect: '200 duplicate = true สต็อกไม่ลดซ้ำ' }, async () => {
    const p = await newProduct(100), bill = uniq('BILL')
    ok(await sell([[p, 5]], { bill }), 201)
    assert.equal(ok(await sell([[p, 5]], { bill })).duplicate, true)
    assert.equal(await brStock(S.A, p), 95)
})
tc({ id: 'POS-05', ep: SALES, title: 'ส่งบิลเดียวกันพร้อมกัน 5 ครั้ง', type: 'ทำพร้อมกัน', pri: 'สูง', expect: 'ตัดสต็อกครั้งเดียว' }, async () => {
    const p = await newProduct(100), bill = uniq('BILL')
    const rs = await Promise.all(Array.from({ length: 5 }, () => sell([[p, 5]], { bill })))
    assert.equal(rs.filter((r) => r.status === 201).length, 1)
    assert.equal(await brStock(S.A, p), 95)
})
tc({ id: 'POS-06', ep: SALES, title: 'สองสาขาใช้เลขบิลเดียวกัน', type: 'ค่าขอบ', pri: 'สูง', pre: 'สาขาเอบันทึกบิล 0001 แล้ว', input: 'สาขาบีส่งบิล 0001', expect: '201 สต็อกสาขาบีลด 5 และส่งซ้ำในสาขาบีเองยังเป็น duplicate' }, async () => {
    const p = await newProduct(100), bill = uniq('SAME')
    ok(await sell([[p, 5]], { bill }), 201)
    ok(await sell([[p, 5]], { who: S.b, branch: S.B, bill }), 201)
    assert.equal(ok(await sell([[p, 5]], { who: S.b, branch: S.B, bill })).duplicate, true)
    assert.equal(await brStock(S.B, p), 95)
})
tc({ id: 'POS-07', ep: SALES, title: 'สินค้าเดียวกันหลายบรรทัดในบิล', type: 'ค่าขอบ', input: 'P x 2 + P x 3', expect: '201 ตัดรวม 5' }, async () => {
    const p = await newProduct(100)
    ok(await sell([[p, 2], [p, 3]]), 201)
    assert.equal(await brStock(S.A, p), 95)
})
tc({ id: 'POS-08', ep: SALES, title: 'ขายจนถึงจุดสั่งพอดี ระบบร่างคำขอ', type: 'ค่าขอบ', pri: 'สูง', input: 'สต็อก 12 จุดสั่ง 10 ขาย 2', expect: 'draft.added qty = 2000 - 10 = 1990' }, async () => {
    const p = await newProduct(12)
    assert.equal(ok(await sell([[p, 2]]), 201).draft.added.find((x) => x.productId === p).qty, 1990)
})
tc({ id: 'POS-09', ep: SALES, title: 'เหลือเหนือจุดสั่ง 1 ชิ้น ยังไม่ร่าง', type: 'ค่าขอบ', input: 'สต็อก 12 ขาย 1', expect: 'draft = null' }, async () => {
    assert.equal(ok(await sell([[await newProduct(12), 1]]), 201).draft, null)
})
tc({ id: 'POS-10', ep: SALES, title: 'ขายเกินสต็อก', type: 'ค่าขอบ', pri: 'สูง', input: 'สต็อก 2 ขาย 5', expect: '201 ติดลบได้ -3 และแจ้งให้นับสต็อก, คำขอเป็นด่วน' }, async () => {
    const p = await newProduct(2)
    ok(await sell([[p, 5]]), 201)
    assert.equal(await brStock(S.A, p), -3)
    assert.equal((await openReqs(p))[0].priority, 'urgent')
    assert.ok(ok(await S.a.get('/notifications')).items.some((n) => n.type === 'count_needed'))
})
tc({ id: 'POS-11', ep: SALES, title: 'ข้อมูลบิลผิดรูปแบบ', type: 'ข้อมูลผิด', input: 'ไม่มี bill_id, ยาว 41 ตัว, items ว่าง, qty 0 / -1 / 1.5 / "x", สินค้าไม่มีจริง', expect: '400 ทุกแบบ' }, async () => {
    const p = S.p.P1
    for (const o of [{ bill: '' }, { bill: 'x'.repeat(41) }]) ok(await sell([[p, 1]], o), 400)
    ok(await sell([]), 400)
    for (const q of [0, -1, 1.5, 'x', null]) ok(await sell([[p, q]]), 400)
    ok(await sell([[999999, 1]]), 400)
})
tc({ id: 'POS-12', ep: SALES, title: 'สาขาไม่มีจริง / คลังกลาง / สาขาปิด', type: 'ข้อมูลผิด', expect: '404, 404, 409' }, async () => {
    const o = { who: S.anon, h: POS }
    ok(await sell([[S.p.P1, 1]], { ...o, branch: 99999 }), 404)
    ok(await sell([[S.p.P1, 1]], { ...o, branch: S.wh }), 404)
    ok(await sell([[S.p.P1, 1]], { ...o, branch: S.C }), 409)
})
tc({ id: 'POS-13', ep: SALES, title: 'sold_at ไม่ใช่วันที่', type: 'ข้อมูลผิด', input: 'sold_at: "not-a-date"', expect: '400' }, async () => {
    ok(await sell([[S.p.P1, 1]], { sold_at: 'not-a-date' }), 400)
})
tc({ id: 'POS-14', ep: SALES, title: 'รายการในบิลเป็น null', type: 'ข้อมูลผิด', input: 'items: [null]', expect: '400' }, async () => {
    ok(await S.a.post(`/branches/${S.A}/sales`, { bill_id: uniq(), items: [null] }), 400)
})
tc({ id: 'POS-15', ep: SALES, title: 'ขายสินค้าเดียวกันพร้อมกันหลายบิลจนถึงจุดสั่ง', type: 'ทำพร้อมกัน', pri: 'สูง', input: 'สต็อก 12 ส่ง 8 บิลพร้อมกัน บิลละ 1', expect: 'ทุกบิล 201, สต็อก = 4, มีคำขอเปิดใบเดียว' }, async () => {
    const p = await newProduct(12)
    await S.db("UPDATE replenish_request SET status = 'cancelled' WHERE status = 'draft'")
    const rs = await Promise.all(Array.from({ length: 8 }, () => sell([[p, 1]])))
    const bad = rs.filter((r) => r.status !== 201)
    assert.equal(bad.length, 0, `${bad.length} จาก 8 บิลบันทึกไม่สำเร็จ (status ${[...new Set(bad.map((r) => r.status))]})`)
    assert.equal(await brStock(S.A, p), 4)
    assert.equal((await openReqs(p)).length, 1)
})
tc({ id: 'POS-16', ep: SALES, title: 'หลายบิลพร้อมกัน สลับลำดับสินค้า', type: 'ทำพร้อมกัน', pri: 'สูง', input: '10 บิล: [P,Q] สลับ [Q,P]', expect: 'ทุกบิล 201 ไม่มี 500 จาก deadlock' }, async () => {
    const p = await newProduct(1000), q = await newProduct(1000)
    const rs = await Promise.all(Array.from({ length: 10 }, (_, i) => sell(i % 2 ? [[p, 1], [q, 1]] : [[q, 1], [p, 1]])))
    const bad = rs.filter((r) => r.status !== 201)
    assert.equal(bad.length, 0, `${bad.length} จาก 10 บิลบันทึกไม่สำเร็จ (status ${[...new Set(bad.map((r) => r.status))]})`)
})
tc({ id: 'POS-17', ep: SALES, title: 'บิลย้อนหลัง: ยอดเงินกับจำนวนบิลต้องอยู่วันเดียวกัน', type: 'ค่าขอบ', pri: 'กลาง', input: 'sold_at = 3 วันก่อน', expect: 'รายได้วันนี้ไม่เพิ่ม (เหมือนจำนวนบิล)' }, async () => {
    const today = async () => ok(await S.a.get(`/dashboard/branch/${S.A}/sales`)).today
    const x = await today()
    ok(await sell([[S.p.P3, 1]], { sold_at: new Date(Date.now() - 3 * 864e5).toISOString() }), 201)
    const y = await today()
    assert.equal(y.bills, x.bills)
    assert.equal(y.revenue, x.revenue, `จำนวนบิลวันนี้เท่าเดิม แต่รายได้วันนี้เพิ่ม ${y.revenue - x.revenue} บาท`)
})
tc({ id: 'POS-18', ep: SALES, title: 'สินค้าหลายตัวติดลบพร้อมกันในบิลเดียว', type: 'ค่าขอบ', pri: 'สูง', input: '10 สินค้าสต็อก 0 ขายอย่างละ 1', expect: '201 (การขายห้ามถูกปฏิเสธ)' }, async () => {
    const ids = Object.entries(S.p).filter(([k]) => k.startsWith('L')).map(([, v]) => v)
    await S.db('UPDATE branch_stock SET qty = 0 WHERE branch_id = ? AND product_id IN (?)', [S.B, ids])
    ok(await sell(ids.map((i) => [i, 1]), { who: S.b, branch: S.B }), 201)
})

tc({ id: 'POS-19', ep: SALES, title: 'บิลพร้อมกันคนละสินค้า สาขาเดียวกัน ต้องรวมในร่างใบเดียว', type: 'ทำพร้อมกัน', pri: 'สูง', input: '6 สินค้าสต็อก 12 ขายอย่างละ 2 พร้อมกัน', expect: '201 ทั้งหมด, ร่างใบเดียวมี 6 รายการ' }, async () => {
    const ids = []
    for (let i = 0; i < 6; i++) ids.push(await newProduct(12))
    await S.db("UPDATE replenish_request SET status = 'cancelled' WHERE status = 'draft'")
    for (const r of await Promise.all(ids.map((p) => sell([[p, 2]])))) ok(r, 201)
    const d = await S.db("SELECT r.id, COUNT(*) AS n FROM replenish_request r JOIN request_item ri ON ri.request_id = r.id WHERE r.status = 'draft' AND r.branch_id = ? GROUP BY r.id", [S.A])
    assert.deepEqual(d.map((x) => x.n), [6])
})
tc({ id: 'POS-20', ep: SALES, title: 'สองสาขาแตะจุดสั่งพร้อมกัน', type: 'ทำพร้อมกัน', pri: 'สูง', input: '10 รอบ รอบละ 2 สาขา', expect: '201 ทั้งหมด' }, async () => {
    for (let i = 0; i < 10; i++) {
        const p = await newProduct(12)
        await S.db("UPDATE replenish_request SET status = 'cancelled' WHERE status = 'draft'")
        for (const r of await Promise.all([sell([[p, 2]]), sell([[p, 2]], { who: S.b, branch: S.B })])) ok(r, 201)
    }
})
tc({ id: 'POS-21', ep: SALES, title: 'sold_at อยู่ในอนาคตหรือเก่าเกินจริง', type: 'ค่าขอบ', input: 'อีก 2 วัน / ปี 1970', expect: '400 ทั้งคู่ และไม่บันทึกบิล' }, async () => {
    const bill = uniq('BILL')
    for (const sold_at of [new Date(Date.now() + 2 * 864e5).toISOString(), 0]) ok(await sell([[S.p.P1, 1]], { bill, sold_at }), 400)
    assert.equal(await S.one('SELECT bill_id FROM pos_sale WHERE bill_id = ?', [bill]), null)
})
tc({ id: 'CNT-01', ep: COUNT, title: 'นับสต็อกแล้วปรับยอด', pri: 'สูง', input: 'ในระบบ 100 นับได้ 95', expect: 'diff = -5, adjusted = 1, movement reason = adjust' }, async () => {
    const p = await newProduct(100)
    const d = ok(await S.a.post(`/branches/${S.A}/stock-count`, { items: [{ product_id: p, counted: 95 }] }))
    assert.deepEqual([d.items[0].diff, d.adjusted], [-5, 1])
    assert.equal(await brStock(S.A, p), 95)
    assert.equal((await S.one("SELECT `change` FROM stock_movement WHERE product_id = ? AND reason = 'adjust'", [p])).change, -5)
})
tc({ id: 'CNT-02', ep: COUNT, title: 'นับได้เท่าเดิม', type: 'ค่าขอบ', expect: 'adjusted = 0 ไม่เพิ่ม movement' }, async () => {
    const p = await newProduct(100)
    assert.equal(ok(await S.a.post(`/branches/${S.A}/stock-count`, { items: [{ product_id: p, counted: 100 }] })).adjusted, 0)
    assert.equal((await S.one('SELECT COUNT(*) AS n FROM stock_movement WHERE product_id = ?', [p])).n, 0)
})
tc({ id: 'CNT-03', ep: COUNT, title: 'นับได้ 0 ระบบร่างคำขอด่วน', type: 'ค่าขอบ', expect: '200 มีคำขอ urgent' }, async () => {
    const p = await newProduct(100)
    ok(await S.a.post(`/branches/${S.A}/stock-count`, { items: [{ product_id: p, counted: 0 }] }))
    assert.equal((await openReqs(p))[0].priority, 'urgent')
})
tc({ id: 'CNT-04', ep: COUNT, title: 'ข้อมูลผิด และต้องไม่บันทึกบางส่วน', type: 'ข้อมูลผิด', pri: 'สูง', input: 'รายการแรกถูก รายการสอง counted = -1 / สินค้าไม่มีจริง', expect: '400 และรายการแรกไม่ถูกปรับ' }, async () => {
    const p = await newProduct(100)
    ok(await S.a.post(`/branches/${S.A}/stock-count`, { items: [] }), 400)
    for (const bad of [{ product_id: S.p.P1, counted: -1 }, { product_id: 999999, counted: 1 }]) {
        ok(await S.a.post(`/branches/${S.A}/stock-count`, { items: [{ product_id: p, counted: 1 }, bad] }), 400)
    }
    assert.equal(await brStock(S.A, p), 100)
})
tc({ id: 'CNT-05', ep: COUNT, title: 'นับสต็อกให้สาขาอื่น', type: 'สิทธิ์', pri: 'สูง', expect: '403' }, async () => {
    ok(await S.a.post(`/branches/${S.B}/stock-count`, { items: [{ product_id: S.p.P1, counted: 1 }] }), 403)
})
tc({ id: 'CNT-06', ep: COUNT, title: 'counted เป็น null / ว่าง ต้องไม่กลายเป็นนับได้ 0', type: 'ข้อมูลผิด', pri: 'สูง', input: 'counted: null, "", []', expect: '400 สต็อกไม่เปลี่ยน' }, async () => {
    const p = await newProduct(100)
    for (const counted of [null, '', []]) ok(await S.a.post(`/branches/${S.A}/stock-count`, { items: [{ product_id: p, counted }] }), 400)
    assert.equal(await brStock(S.A, p), 100)
})
tc({ id: 'WST-01', ep: WASTE, title: 'บันทึกของเสียครบ 3 สาเหตุ', pri: 'สูง', input: 'expired, damaged, other อย่างละ 2', expect: '201, สต็อก -6, note ขึ้นต้นด้วยสาเหตุ' }, async () => {
    const p = await newProduct(100)
    for (const reason of ['expired', 'damaged', 'other']) ok(await S.a.post(`/branches/${S.A}/waste`, { product_id: p, qty: 2, reason, note: 'กล่องบุบ' }), 201)
    assert.equal(await brStock(S.A, p), 94)
    assert.equal((await S.one('SELECT note FROM stock_movement WHERE product_id = ? ORDER BY id LIMIT 1', [p])).note, 'หมดอายุ · กล่องบุบ')
})
tc({ id: 'WST-02', ep: WASTE, title: 'ข้อมูลผิด', type: 'ข้อมูลผิด', input: 'reason แปลก, qty 0, สินค้าไม่มีจริง', expect: '400 ทุกแบบ' }, async () => {
    const f = (o) => S.a.post(`/branches/${S.A}/waste`, { product_id: S.p.P1, qty: 1, reason: 'expired', ...o })
    for (const o of [{ reason: 'stolen' }, { qty: 0 }, { product_id: 999999 }]) ok(await f(o), 400)
})
tc({ id: 'WST-03', ep: WASTE, title: 'ของเสียมากกว่ายอดในระบบ (ระบบตั้งใจให้ติดลบได้)', type: 'ค่าขอบ', input: 'มี 5 ทิ้ง 8', expect: '201 สต็อก = -3 และร่างคำขอด่วน' }, async () => {
    const p = await newProduct(5)
    ok(await S.a.post(`/branches/${S.A}/waste`, { product_id: p, qty: 8, reason: 'expired' }), 201)
    assert.equal(await brStock(S.A, p), -3)
    assert.equal((await openReqs(p))[0].priority, 'urgent')
})
tc({ id: 'WST-04', ep: WASTE, title: 'บันทึกของเสียให้สาขาอื่น', type: 'สิทธิ์', pri: 'สูง', expect: '403' }, async () => {
    ok(await S.a.post(`/branches/${S.B}/waste`, { product_id: S.p.P1, qty: 1, reason: 'expired' }), 403)
})
