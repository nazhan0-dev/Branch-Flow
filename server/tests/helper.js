// ตัวช่วยของชุดทดสอบ API: ฐานข้อมูลแยก, ข้อมูลตั้งต้น, client ที่จำ cookie และตัวลงทะเบียน test case
//
// ความปลอดภัยของข้อมูล: ใช้ฐานข้อมูลชื่อ <ชื่อเดิม>_test เท่านั้น (สร้างใหม่ทุกไฟล์) ไม่แตะฐานข้อมูลที่ใช้งานอยู่
// ตั้ง TEST_DATABASE_URL ได้ถ้าต้องการใช้ MySQL เครื่องอื่น (ชื่อฐานข้อมูลต้องลงท้ายด้วย _test)
try { process.loadEnvFile(require('path').join(__dirname, '..', '.env')) } catch {}

const testUrl = () => {
    const u = new URL(process.env.TEST_DATABASE_URL || process.env.DATABASE_URL || 'mysql://root@localhost:3306/branch_logistics')
    if (!process.env.TEST_DATABASE_URL && !u.pathname.endsWith('_test')) u.pathname += '_test'
    if (!/^\/[A-Za-z0-9_]+_test$/.test(u.pathname)) throw new Error('ชื่อฐานข้อมูลทดสอบต้องลงท้ายด้วย _test')
    return u
}
const url = testUrl()
Object.assign(process.env, {
    DATABASE_URL: url.toString(),
    NODE_ENV: 'test',
    SECRET: 'secret-for-api-tests-only-0123456789',
    POS_API_KEY: 'pos-test-key',
    CLIENT_URL: 'http://localhost:5173',
    COOKIE_SAMESITE: 'lax',
    AUTO_SUBMIT_MINUTES: '120',
})

const fs = require('fs')
const path = require('path')
const assert = require('node:assert/strict')
const { test, before, after } = require('node:test')
const mysql = require('mysql2/promise')
const { dbOptions } = require('../config/dbOptions')
const bcrypt = require('bcryptjs')

const PASS = 'Test@1234'
const S = {} // สถานะของไฟล์ทดสอบที่กำลังรัน: base, id ต่าง ๆ และ client ของแต่ละบทบาท
let db, one, server

// ---------- HTTP client ----------
const client = () => {
    let cookie = ''
    const raw = async (method, p, { body, headers = {} } = {}) => {
        const res = await fetch(S.base + p, { method, body, headers: { ...(cookie ? { Cookie: cookie } : {}), ...headers } })
        const set = res.headers.get('set-cookie')
        if (set) cookie = set.split(';')[0]
        const txt = await res.text()
        let data = null
        try { data = JSON.parse(txt) } catch { data = txt }
        return { status: res.status, data, headers: res.headers }
    }
    const call = (method, p, body, headers = {}) =>
        raw(method, `/api${p}`, { body: body === undefined ? undefined : JSON.stringify(body), headers: { 'Content-Type': 'application/json', ...headers } })
    return {
        raw, call,
        get: (p, h) => call('GET', p, undefined, h),
        post: (p, b = {}, h) => call('POST', p, b, h),
        patch: (p, b = {}, h) => call('PATCH', p, b, h),
        login: (email, password = PASS) => call('POST', '/auth/login', { email, password }),
        cookie: () => cookie,
        setCookie: (c) => { cookie = c },
    }
}
const loginAs = async (email, password = PASS) => {
    const c = client()
    const r = await c.login(email, password)
    assert.equal(r.status, 200, `ล็อกอิน ${email} ไม่สำเร็จ`)
    return c
}

// ---------- ข้อมูลตั้งต้น ----------
const seed = async () => {
    const name = url.pathname.slice(1)
    const root = new URL(url); root.pathname = '/'
    const c = await mysql.createConnection({ ...dbOptions(root.toString()), multipleStatements: true })
    await c.query(`DROP DATABASE IF EXISTS \`${name}\`; CREATE DATABASE \`${name}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; USE \`${name}\``)
    await c.query(fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8'))
    await c.query('INSERT INTO branch (code, name, region, address, lat, lng, is_warehouse, active) VALUES ?', [[
        ['WH01', 'คลังกลาง', 'กรุงเทพฯ', '-', 13.9036, 100.528, 1, 1],
        ['A01', 'สาขาเอ', 'กรุงเทพฯ', '-', 13.8735, 100.6146, 0, 1],
        ['B01', 'สาขาบี', 'ภาคเหนือ', '-', 13.727, 100.776, 0, 1],
        ['C01', 'สาขาปิด', 'ภาคใต้', '-', 13.8, 100.5, 0, 0],
    ]])
    // P1–P3 ใช้ทั่วไป, L01–L10 ชื่อยาวแบบสินค้าจริง ใช้ทดสอบคำขอที่มีหลายรายการ
    const products = [['P1', 'นมจืด', 0.5, 20], ['P2', 'น้ำดื่ม', 1, 10], ['P3', 'ข้าวสาร', 10, 200]]
    for (let i = 1; i <= 10; i++) products.push([`L${String(i).padStart(2, '0')}`, `บะหมี่กึ่งสำเร็จรูปรสต้มยำ ${i}`, 0.1, 7])
    await c.query('INSERT INTO product (sku, name, category, weight_kg, price) VALUES ?', [products.map(([s, n, w, p]) => [s, n, 'ทั่วไป', w, p])])
    await c.query('INSERT INTO warehouse_stock (product_id, qty, reorder_point) SELECT id, 100000, 100 FROM product')
    await c.query('INSERT INTO branch_stock (branch_id, product_id, qty, reorder_point, max_qty) SELECT b.id, p.id, 1000, 10, 2000 FROM branch b JOIN product p WHERE b.is_warehouse = 0')
    await c.query('INSERT INTO vehicle (plate, type, capacity_kg, status) VALUES ?', [[['BIG-1', 'รถ 6 ล้อ', 3500, 'available'], ['FIX-1', 'รถ 4 ล้อ', 1500, 'maintenance'], ['OLD-1', 'รถ 4 ล้อ', 1500, 'retired']]])
    const hash = await bcrypt.hash(PASS, 4)
    const [bs] = await c.query('SELECT id, code FROM branch')
    const bid = Object.fromEntries(bs.map((b) => [b.code, b.id]))
    await c.query('INSERT INTO user (email, password, name, role, branch_id, enabled) VALUES ?', [[
        ['admin@t.test', hash, 'แอดมิน', 'admin', null, 1],
        ['exec@t.test', hash, 'ผู้บริหาร', 'executive', null, 1],
        ['a@t.test', hash, 'พนักงานเอ', 'branch', bid.A01, 1],
        ['b@t.test', hash, 'พนักงานบี', 'branch', bid.B01, 1],
        ['c@t.test', hash, 'พนักงานสาขาปิด', 'branch', bid.C01, 1],
        ['driver@t.test', hash, 'คนขับหนึ่ง', 'driver', null, 1],
        ['off@t.test', hash, 'คนขับปิดบัญชี', 'driver', null, 0],
    ]])
    const [ps] = await c.query('SELECT id, sku FROM product')
    const [us] = await c.query('SELECT id, email FROM user')
    const [vs] = await c.query('SELECT id, plate FROM vehicle')
    await c.end()
    Object.assign(S, {
        hash,
        wh: bid.WH01, A: bid.A01, B: bid.B01, C: bid.C01,
        p: Object.fromEntries(ps.map((x) => [x.sku, x.id])),
        u: Object.fromEntries(us.map((x) => [x.email.split('@')[0], x.id])),
        v: Object.fromEntries(vs.map((x) => [x.plate, x.id])),
    })
}

// ---------- ทางลัดสร้างสถานะ ----------
let seq = 0
const uniq = (p = 'X') => `${p}${Date.now().toString(36).slice(-4)}${(++seq).toString(36)}`.toUpperCase()
const newVehicle = async (cap = 3500) => (await db('INSERT INTO vehicle (plate, type, capacity_kg) VALUES (?, ?, ?)', [uniq('V'), 'รถ 4 ล้อ', cap])).insertId
const newDriver = async () => {
    const email = `${uniq('d').toLowerCase()}@t.test`
    const id = (await db("INSERT INTO user (email, password, name, role) VALUES (?, ?, ?, 'driver')", [email, S.hash, 'คนขับ'])).insertId
    return { id, email, api: await loginAs(email) }
}
const newProduct = async (qty = 1000, { wh = 1000, rp = 10, max = 2000 } = {}) => {
    const id = (await db("INSERT INTO product (sku, name, category, weight_kg, price) VALUES (?, 'สินค้าทดสอบ', 'ทั่วไป', 1, 10)", [uniq('T').slice(0, 10)])).insertId
    await db('INSERT INTO warehouse_stock (product_id, qty) VALUES (?, ?)', [id, wh])
    await db('INSERT INTO branch_stock (branch_id, product_id, qty, reorder_point, max_qty) SELECT id, ?, ?, ?, ? FROM branch WHERE is_warehouse = 0', [id, qty, rp, max])
    return id
}
const ok = (r, status = 200) => {
    assert.equal(r.status, status, `คาดว่า ${status} แต่ได้ ${r.status}: ${JSON.stringify(r.data).slice(0, 200)}`)
    return r.data
}
const newRequest = async (items = [[S.p.P1, 10]], who = S.a) => ok(await who.post('/requests', { items: items.map(([product_id, qty]) => ({ product_id, qty })) }), 201).id
const approved = async (items, who) => {
    const id = await newRequest(items, who)
    ok(await S.admin.post(`/requests/${id}/approve`))
    return id
}
// สร้างเที่ยวถึงขั้นที่ต้องการ: assigned | accepted | on_route | arrived
const newTrip = async (upTo = 'assigned', { items, who, requests } = {}) => {
    const reqs = requests || [await approved(items, who)]
    const driver = await newDriver()
    const vehicle = await newVehicle()
    const id = ok(await S.admin.post('/trips', { driver_id: driver.id, vehicle_id: vehicle, request_ids: reqs }), 201).id
    const stops = await db('SELECT id FROM trip_stop WHERE trip_id = ? ORDER BY seq', [id])
    const t = { id, driver, vehicle, requests: reqs, request: reqs[0], stops: stops.map((s) => s.id) }
    if (upTo === 'assigned') return t
    ok(await driver.api.post(`/trips/${id}/accept`))
    if (upTo === 'accepted') return t
    ok(await driver.api.post(`/trips/${id}/start`))
    if (upTo === 'on_route') return t
    for (const s of t.stops) ok(await driver.api.post(`/trips/${id}/stops/${s}/arrive`))
    return t
}
const whStock = (pid) => one('SELECT qty, reserved_qty AS reserved FROM warehouse_stock WHERE product_id = ?', [pid])
const brStock = async (bid, pid) => (await one('SELECT qty FROM branch_stock WHERE branch_id = ? AND product_id = ?', [bid, pid])).qty
const status = async (table, id) => (await one(`SELECT status FROM ${table} WHERE id = ?`, [id])).status

// ---------- ลงทะเบียน test case ----------
// tc({ id, ep, title, type, pri, pre, input, expect, bug }, fn)
//   bug = รหัสบั๊กที่รู้แล้ว: เทสต์จะรันและแสดงเป็น TODO (ไม่ทำให้ทั้งชุดแดง) แก้แล้วเทสต์ผ่าน ให้ลบ bug ออก
const record = (row) => process.env.TEST_REPORT && fs.appendFileSync(process.env.TEST_REPORT, JSON.stringify(row) + '\n')
const suite = (module) => {
    before(async () => {
        if (!process.env.TEST_DEBUG) console.error = () => {} // error 500 ที่ตั้งใจยิงจะไม่รกหน้าจอ
        await seed()
        ;({ server } = require('../server'))
        const cfg = require('../config/db')
        db = cfg.query
        one = cfg.one
        S.db = db
        S.one = one
        S.app = require('../server').app
        await new Promise((r) => server.listen(0, '127.0.0.1', r))
        S.base = `http://127.0.0.1:${server.address().port}`
        S.anon = client()
        for (const k of ['admin', 'exec', 'a', 'b', 'driver']) S[k] = await loginAs(`${k}@t.test`)
    })
    after(async () => {
        server.closeAllConnections()
        await new Promise((r) => server.close(r))
        await require('../config/db').pool.end()
    })
    return (c, fn) => test(`${c.id} ${c.ep} — ${c.title}`, { todo: c.bug || false }, async () => {
        const row = { module, type: 'ปกติ', pri: 'กลาง', pre: '-', input: '-', ...c }
        try {
            await fn()
            record({ ...row, result: 'PASS', actual: 'ตรงตามที่คาด' })
        } catch (err) {
            record({ ...row, result: 'FAIL', actual: String(err.message).split('\n')[0] })
            throw err
        }
    })
}

module.exports = { S, PASS, assert, client, loginAs, suite, ok, uniq, newVehicle, newDriver, newProduct, newRequest, approved, newTrip, whStock, brStock, status }
