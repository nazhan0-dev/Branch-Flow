// ตารางสิทธิ์ของทุกเส้น: ไม่ล็อกอิน = 401, บทบาทที่ไม่มีสิทธิ์ = 403
// เพิ่ม API ใหม่แล้วไม่ใส่ในตารางนี้ PERM-00 จะไม่ผ่าน
const { S, assert, suite, ok } = require('../helper')
const tc = suite('สิทธิ์การเข้าถึง')

const ALL = ['admin', 'exec', 'a', 'driver']
const NAME = { admin: 'Admin', exec: 'ผู้บริหาร', a: 'สาขา', driver: 'คนขับ' }
const M = [
    ['GET', '/auth/me', ALL],
    ['GET', '/products', ALL],
    ['POST', '/products', ['admin']],
    ['GET', '/branches', ALL],
    ['POST', '/branches', ['admin']],
    ['PATCH', '/branches/:id', ['admin']],
    ['GET', '/branches/:id/stock', ['admin', 'exec', 'a']],
    ['POST', '/branches/:id/sales', ['a']],
    ['POST', '/branches/:id/stock-count', ['a']],
    ['POST', '/branches/:id/waste', ['a']],
    ['POST', '/branches/:id/users', ['admin']],
    ['GET', '/admin/branches/:id', ['admin']],
    ['GET', '/admin/regions', ['admin']],
    ['PATCH', '/branch-users/:id', ['admin']],
    ['POST', '/branch-users/:id/password', ['admin']],
    ['GET', '/requests', ['admin', 'exec', 'a']],
    ['GET', '/requests/:id', ['admin', 'exec', 'a']],
    ['POST', '/requests', ['admin', 'a']],
    ['PATCH', '/requests/:id', ['a']],
    ['POST', '/requests/:id/submit', ['a']],
    ['POST', '/requests/:id/approve', ['admin']],
    ['POST', '/requests/:id/reject', ['admin']],
    ['POST', '/requests/:id/cancel', ['admin', 'a']],
    ['POST', '/requests/:id/receive', ['a']],
    ['GET', '/vehicles', ['admin', 'exec']],
    ['GET', '/drivers', ['admin', 'exec']],
    ['POST', '/trips', ['admin']],
    ['GET', '/trips', ALL],
    ['GET', '/trips/:id', ALL],
    ['POST', '/trips/:id/cancel', ['admin']],
    ['POST', '/trips/:id/accept', ['driver']],
    ['POST', '/trips/:id/start', ['driver']],
    ['POST', '/trips/:id/location', ['driver']],
    ['POST', '/trips/:id/stops/:stopId/arrive', ['driver']],
    ['GET', '/warehouse/stock', ['admin', 'exec']],
    ['GET', '/warehouse/allocation/:productId', ['admin']],
    ['POST', '/warehouse/receive', ['admin']],
    ['GET', '/notifications', ALL],
    ['POST', '/notifications/read-all', ALL],
    ['POST', '/notifications/:id/read', ALL],
    ['GET', '/dashboard/overview', ['admin', 'exec']],
    ['GET', '/dashboard/branches', ['admin', 'exec']],
    ['GET', '/dashboard/branch/:id', ['admin', 'exec', 'a']],
    ['GET', '/dashboard/branch/:id/sales', ['admin', 'exec', 'a']],
    ['GET', '/fleet/vehicles', ['admin']],
    ['POST', '/fleet/vehicles', ['admin']],
    ['PATCH', '/fleet/vehicles/:id', ['admin']],
    ['GET', '/fleet/drivers', ['admin']],
    ['POST', '/fleet/drivers', ['admin']],
    ['PATCH', '/fleet/drivers/:id', ['admin']],
    ['POST', '/fleet/drivers/:id/password', ['admin']],
]
const PUBLIC = ['GET /health', 'POST /auth/login', 'POST /auth/logout']

tc({ id: 'PERM-00', ep: 'ทุกเส้น', title: 'ทุก API ใน server อยู่ในตารางสิทธิ์', type: 'สิทธิ์', pri: 'สูง', expect: 'ไม่มีเส้นที่ตกหล่นหรือเกินมา' }, async () => {
    const found = new Set()
    const walk = (stack) => {
        for (const l of stack) {
            if (l.route) for (const m of Object.keys(l.route.methods)) found.add(`${m.toUpperCase()} ${l.route.path.replace(/^\/api/, '')}`)
            else if (l.handle?.stack) walk(l.handle.stack)
        }
    }
    walk(S.app.router.stack)
    assert.deepEqual([...found].sort(), [...M.map(([m, p]) => `${m} ${p}`), ...PUBLIC].sort())
})

M.forEach(([method, path, roles], i) => {
    const denied = ALL.filter((r) => !roles.includes(r))
    const names = denied.map((r) => NAME[r]).join(', ')
    tc({
        id: `PERM-${String(i + 1).padStart(2, '0')}`, ep: `${method} ${path}`, type: 'สิทธิ์', pri: 'สูง',
        title: denied.length ? `ไม่ล็อกอิน และบทบาทที่ไม่มีสิทธิ์ (${names})` : 'ไม่ล็อกอินเรียกไม่ได้ ทุกบทบาทเรียกได้',
        expect: denied.length ? `ไม่ล็อกอิน = 401, ${names} = 403` : 'ไม่ล็อกอิน = 401, ทุกบทบาทไม่ใช่ 401/403',
    }, async () => {
        const url = path.replace('/branches/:id', `/branches/${S.A}`).replace('/branch/:id', `/branch/${S.A}`).replace(/:\w+/g, '1')
        const body = method === 'GET' ? undefined : {}
        ok(await S.anon.call(method, url, body), 401)
        for (const r of denied) ok(await S[r].call(method, url, body), 403)
        if (!denied.length && !path.includes(':')) for (const r of roles) assert.ok(![401, 403].includes((await S[r].call(method, url, body)).status), `${r} ควรเรียกได้`)
    })
})
