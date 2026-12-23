import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, ArrowRight, LogIn, MousePointer2, Truck as TruckIcon, Store, X } from 'lucide-react'
import { LogoMark, Wordmark } from '../components/Logo'

/* =====================================================================
   หน้าแรกก่อนเข้าสู่ระบบ: เมืองจำลองแบบ isometric (คลังกลาง → รถ → สาขา)
   - เลื่อนเมาส์ / ปุ่มลูกศร / ปัดจอ เพื่อพากล้องไปดูแต่ละขั้นตอนของระบบ
   - กดที่สาขาหรือรถ เพื่อดูข้อมูลและให้กล้องตาม
   ===================================================================== */

// ---------- การฉายภาพ isometric: พิกัดโลก (x, y, z) → พิกัดจอ ----------
const U = 15
const C = Math.cos(Math.PI / 6)
const S = 0.5
const P = (x, y, z = 0) => [(x - y) * C * U, (x + y) * S * U - z * U]
const pts = (...ps) => ps.map((p) => p.join(',')).join(' ')
// ระนาบสำหรับวาดของ "แปะ" บนผนัง/หลังคา: หน่วยในระนาบ = หน่วยโลก (v ชี้ลงล่าง)
const onY = (x, y, z) => { const [ox, oy] = P(x, y, z); return `matrix(${C * U},${S * U},0,${U},${ox},${oy})` } // ผนังด้านหน้า-ซ้าย (y คงที่)
const onX = (x, y, z) => { const [ox, oy] = P(x, y, z); return `matrix(${C * U},${-S * U},0,${U},${ox},${oy})` } // ผนังด้านหน้า-ขวา (x คงที่)
const onTop = (x, y, z) => { const [ox, oy] = P(x, y, z); return `matrix(${C * U},${S * U},${-C * U},${S * U},${ox},${oy})` } // พื้น/หลังคา

const INK = '#141614'
const BRAND = { top: '#2fbf6f', fy: '#22a45d', fx: '#1b8a4c' }
const WHITE = { top: '#ffffff', fy: '#f3f5f1', fx: '#dfe4dc' }
const GLASS = { top: '#ffffff', fy: '#e6f4ec', fx: '#cfe8da' }
const KRAFT = { top: '#efd7ae', fy: '#e2c08c', fx: '#cfa86f' }
const STEEL = { top: '#e9ece7', fy: '#cfd5cb', fx: '#bcc4b8' }
const DARK = { top: '#3a403a', fy: '#262b26', fx: '#1c201c' }

function Box({ x, y, z = 0, w, d, h, c }) {
    const a = P(x, y + d, z), b = P(x + w, y + d, z), cc = P(x + w, y, z)
    const a2 = P(x, y + d, z + h), b2 = P(x + w, y + d, z + h), c2 = P(x + w, y, z + h), o2 = P(x, y, z + h)
    return (
        <g strokeLinejoin="round">
            <polygon points={pts(a, b, b2, a2)} fill={c.fy} />
            <polygon points={pts(b, cc, c2, b2)} fill={c.fx} />
            <polygon points={pts(o2, c2, b2, a2)} fill={c.top} />
        </g>
    )
}
const Tile = ({ x, y, w, d, z = 0, fill, opacity }) => (
    <polygon points={pts(P(x, y, z), P(x + w, y, z), P(x + w, y + d, z), P(x, y + d, z))} fill={fill} opacity={opacity} />
)
const Rect = (u0, u1, z0, z1, props) => <rect x={Math.min(u0, u1)} y={-z1} width={Math.abs(u1 - u0)} height={z1 - z0} {...props} />

// ---------- โลก ----------
const WORLD = { x0: -46, y0: -44, x1: 146, y1: 130 }
const ROADS = [
    { x: -46, y: 26, w: 192, d: 4 }, // ถนนสาย A (ตะวันออก-ตะวันตก)
    { x: -46, y: 56, w: 192, d: 4 }, // ถนนสาย C
    { x: 44, y: -44, w: 4, d: 174 }, // ถนนสาย B (เหนือ-ใต้)
    { x: 74, y: -44, w: 4, d: 174 }, // ถนนสาย D
    { x: 12, y: 30, w: 4, d: 100 }, // ถนนสาย E
    { x: -46, y: -16, w: 192, d: 4 }, // ถนนรอบนอก (เหนือ)
    { x: -46, y: 92, w: 192, d: 4 }, // ถนนรอบนอก (ใต้)
    { x: -22, y: -44, w: 4, d: 174 }, // ถนนรอบนอก (ตะวันตก)
    { x: 104, y: -44, w: 4, d: 174 }, // ถนนรอบนอก (ตะวันออก)
]
const CORE = { x0: -2, y0: -2, x1: 98, y1: 84 }
// ขนาดร้านสาขา (กว้าง x ลึก x สูง)
const SW = 8, SD = 6.5, SH = 4.4
const BRANCHES = [
    { id: 'bangna', name: 'สาขาบางนา', x: 3, y: 33, park: [3, 30, 8, 3], stock: 18, low: 8 },
    { id: 'rama9', name: 'สาขาพระราม 9', x: 22, y: 33, park: [22, 30, 8, 3], stock: 64, low: 2 },
    { id: 'ladprao', name: 'สาขาลาดพร้าว', x: 51, y: 10, park: [48, 10, 3, 6.5], stock: 41, low: 5 },
    { id: 'huaikhwang', name: 'สาขาห้วยขวาง', x: 63, y: 16.5, park: [63, 23, 8, 3], stock: 71, low: 1 },
    { id: 'rangsit', name: 'สาขารังสิต', x: 51, y: 35, park: [48, 35, 3, 6.5], stock: 77, low: 1 },
    { id: 'ari', name: 'สาขาอารีย์', x: 51, y: 46, park: [48, 46, 3, 6.5], stock: 55, low: 3 },
    { id: 'bangkapi', name: 'สาขาบางกะปิ', x: 81, y: 10, park: [78, 10, 3, 6.5], stock: 83, low: 0 },
    { id: 'minburi', name: 'สาขามีนบุรี', x: 81, y: 35, park: [78, 35, 3, 6.5], stock: 36, low: 6 },
    { id: 'bangphli', name: 'สาขาบางพลี', x: 81, y: 63, park: [78, 63, 3, 6.5], stock: 48, low: 4 },
    { id: 'bangkhae', name: 'สาขาบางแค', x: 51, y: 63, park: [48, 63, 3, 6.5], stock: 69, low: 2 },
    { id: 'silom', name: 'สาขาสีลม', x: 17.5, y: 63, park: [17.5, 60, 8, 3], stock: 88, low: 0 },
    { id: 'pinklao', name: 'สาขาปิ่นเกล้า', x: 3, y: 63, park: [3, 60, 8, 3], stock: 52, low: 3 },
]
const mid = (b, z = 0) => [b.x + SW / 2, b.y + SD / 2, z]
const branchById = Object.fromEntries(BRANCHES.map((b) => [b.id, b]))
const LAMPS = [
    ...[4, 40, 54, 66, 88].map((x) => [x, 25.3]),
    ...[6, 24, 36, 62, 88].map((x) => [x, 55.3]),
    ...[38, 50, 70].map((y) => [43.3, y]),
    ...[6, 22, 46, 72].map((y) => [73.3, y]),
]
const POND = { cx: 32, cy: 72, rx: 6, ry: 4 }

// อาคารรอบนอก (บ้าน ตึกแถว คอนโด สำนักงาน) ให้เมืองดูเต็ม
const BLD_TONES = [
    { top: '#ffffff', fy: '#f3f5f1', fx: '#dfe4dc', win: '#cfe0e6', roof: '#e9ece7' },
    { top: '#f4efe6', fy: '#ece4d6', fx: '#d9cfbd', win: '#c9dbe2', roof: '#d97a5c' },
    { top: '#eef2f6', fy: '#e2e8ee', fx: '#ccd5de', win: '#b9d2dc', roof: '#8ea3b8' },
    { top: '#f6f3ea', fy: '#efe9da', fx: '#ddd4be', win: '#cfe3d8', roof: '#c9a46a' },
]
function makeFillers() {
    let seed = 91
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
    const hitRoad = (x, y, w, d) => ROADS.some((r) => x < r.x + r.w + 1.2 && x + w > r.x - 1.2 && y < r.y + r.d + 1.2 && y + d > r.y - 1.2)
    const inCore = (x, y, w, d) => x < CORE.x1 && x + w > CORE.x0 && y < CORE.y1 && y + d > CORE.y0
    const out = []
    for (let gx = WORLD.x0 + 2; gx < WORLD.x1 - 6; gx += 8)
        for (let gy = WORLD.y0 + 2; gy < WORLD.y1 - 6; gy += 8) {
            if (rnd() < 0.42) continue
            const tall = rnd() < 0.22
            const w = tall ? 4.5 + rnd() * 1.5 : 3.6 + rnd() * 2.4
            const d = tall ? 4.5 + rnd() * 1.5 : 3.4 + rnd() * 1.6
            const h = tall ? 8 + Math.floor(rnd() * 4) * 2.2 : 2.2 + Math.floor(rnd() * 2) * 1.5
            const x = gx + rnd() * (8 - w), y = gy + rnd() * (8 - d)
            if (hitRoad(x, y, w, d) || inCore(x - 2, y - 2, w + 4, d + 4)) continue
            out.push({ x: +x.toFixed(2), y: +y.toFixed(2), w: +w.toFixed(2), d: +d.toFixed(2), h, tall, tone: Math.floor(rnd() * BLD_TONES.length) })
        }
    return out
}
const FILLERS = makeFillers()
const TREE_TONES = [
    ['#6fbf8e', '#8fd4aa', '#4f9f70'],
    ['#7cc89c', '#9bd8b4', '#5aa97b'],
    ['#88c98a', '#a8dca6', '#62a865'],
    ['#5fb184', '#7fcaa0', '#438f63'],
    ['#9ccf7f', '#b9e09c', '#78ab5c'],
]

// ต้นไม้: สุ่มแบบคงที่ (seed) วางเฉพาะพื้นที่ว่าง
function makeTrees() {
    let seed = 7
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
    const blocks = [
        ...ROADS.map((r) => [r.x - 1, r.y - 1, r.w + 2, r.d + 2]),
        ...BRANCHES.flatMap((b) => [[b.x - 1.2, b.y - 1.2, SW + 2.4, SD + 2.4], [b.park[0] - 0.8, b.park[1] - 0.8, b.park[2] + 1.6, b.park[3] + 1.6]]),
        [12.5, 2.5, 25, 24], [37, 2.5, 7, 8], [0.5, 6.5, 10, 9], [7.5, 17.5, 7, 7],
        [POND.cx - POND.rx - 1.5, POND.cy - POND.ry - 1.5, POND.rx * 2 + 3, POND.ry * 2 + 3],
    ]
    blocks.push(...FILLERS.map((f) => [f.x - 1, f.y - 1, f.w + 2, f.d + 2]))
    const free = (x, y) => x > WORLD.x0 + 1 && y > WORLD.y0 + 1 && x < WORLD.x1 - 1 && y < WORLD.y1 - 1 && !blocks.some(([bx, by, bw, bd]) => x > bx && x < bx + bw && y > by && y < by + bd)
    const out = []
    for (let gx = WORLD.x0; gx < WORLD.x1; gx += 3.4)
        for (let gy = WORLD.y0; gy < WORLD.y1; gy += 3.4) {
            const x = gx + rnd() * 2.2, y = gy + rnd() * 2.2
            const core = x > CORE.x0 && x < CORE.x1 && y > CORE.y0 && y < CORE.y1
            const keep = rnd() < (core ? 0.5 : 0.3)
            const sz = 0.8 + rnd() * 0.5, tone = Math.floor(rnd() * TREE_TONES.length)
            if (keep && free(x, y)) out.push([+x.toFixed(2), +y.toFixed(2), +sz.toFixed(2), tone])
        }
    return out
}
const TREES = makeTrees()
const GRASS = (() => {
    let seed = 23
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
    const out = []
    for (let i = 0; i < 46; i++) {
        const w = 8 + rnd() * 18, d = 6 + rnd() * 14
        out.push([+(WORLD.x0 + rnd() * (WORLD.x1 - WORLD.x0 - w)).toFixed(1), +(WORLD.y0 + rnd() * (WORLD.y1 - WORLD.y0 - d)).toFixed(1), +w.toFixed(1), +d.toFixed(1), rnd() < 0.5 ? '#d9e5cf' : '#e9efe2'])
    }
    return out
})()

function Warehouse() {
    const x = 14, y = 4, w = 22, d = 14, h = 7
    return (
        <g>
            <Box x={x} y={y} w={w} d={d} h={h} c={WHITE} />
            <g transform={onY(x, y + d, h)}>
                <rect x={0} y={0} width={w} height={0.9} fill={BRAND.fy} />
                <text x={1.2} y={2.7} fontSize={1.5} fontWeight={600} fill={INK}>Branch<tspan fill={BRAND.fy}>Flow</tspan></text>
                <text x={1.25} y={3.6} fontSize={0.62} fill="#7a7f78">คลังกลาง · Central DC</text>
                {[4, 8, 12, 16].map((u) => (
                    <g key={u}>
                        <rect x={u} y={3.9} width={2.6} height={3.1} fill="#d6dcd2" />
                        {[0.6, 1.2, 1.8, 2.4].map((v) => <rect key={v} x={u} y={3.9 + v} width={2.6} height={0.06} fill="#c3cabf" />)}
                        <rect x={u - 0.15} y={3.75} width={2.9} height={0.18} fill={BRAND.fx} />
                    </g>
                ))}
            </g>
            <g transform={onX(x + w, y + d, h)}>
                <rect x={0} y={0} width={d} height={0.9} fill={BRAND.fx} />
                {[1.5, 4.5, 7.5, 10.5].map((u) => <rect key={u} x={u} y={2.2} width={2} height={1.3} fill="#c9d8cd" />)}
                <rect x={5.6} y={4.4} width={2.4} height={2.6} fill="#c3cabf" />
            </g>
            <g transform={onTop(x, y, h)}>
                {[2, 6, 10, 14, 18].map((u) => <rect key={u} x={u} y={2} width={1.6} height={10} fill="#e8eee5" />)}
            </g>
            <Box x={30} y={6} z={h} w={2.2} d={2} h={0.9} c={STEEL} />
            <Box x={33} y={6} z={h} w={1.6} d={1.6} h={0.7} c={STEEL} />
        </g>
    )
}

function Hub() {
    const x = 38.5, y = 4, w = 4, d = 5, h = 11
    return (
        <g>
            <Box x={x} y={y} w={w} d={d} h={h} c={GLASS} />
            <g transform={onY(x, y + d, h)}>
                {Array.from({ length: 7 }, (_, i) => <rect key={i} x={0.3} y={0.8 + i * 1.45} width={w - 0.6} height={0.75} fill="#bfe3cf" />)}
            </g>
            <g transform={onX(x + w, y + d, h)}>
                {Array.from({ length: 7 }, (_, i) => <rect key={i} x={0.3} y={0.8 + i * 1.45} width={d - 0.6} height={0.75} fill="#a9d6bd" />)}
            </g>
            <Box x={x + 1.4} y={y + 1.9} z={h} w={1.2} d={1.2} h={0.6} c={STEEL} />
            <line x1={P(40.5, 6.5, h + 0.6)[0]} y1={P(40.5, 6.5, h + 0.6)[1]} x2={P(40.5, 6.5, h + 3)[0]} y2={P(40.5, 6.5, h + 3)[1]} stroke={INK} strokeWidth={1.2} />
            <circle cx={P(40.5, 6.5, h + 3)[0]} cy={P(40.5, 6.5, h + 3)[1]} r={2.6} fill={BRAND.fy} />
        </g>
    )
}

function Shop({ b, on }) {
    const { x, y, name } = b
    const w = SW, d = SD, h = SH
    return (
        <g className="bl-pick" style={{ cursor: 'pointer' }} onClick={() => on.current.pick({ type: 'branch', id: b.id })} onMouseEnter={() => on.current.hover(b.id)} onMouseLeave={() => on.current.hover(null)}>
            <Tile x={x - 0.5} y={y - 0.5} w={w + 1} d={d + 1} fill="#d3ddcf" />
            {/* ฐานอาคาร + ตัวร้าน */}
            <Box x={x - 0.15} y={y - 0.15} w={w + 0.3} d={d + 0.3} h={0.3} c={STEEL} />
            <Box x={x} y={y} z={0.3} w={w} d={d} h={h - 0.3} c={WHITE} />
            {/* ด้านหน้า: กันสาดลายเขียว-ขาว กระจกโชว์ ประตู */}
            <g transform={onY(x, y + d, h)}>
                <rect x={0} y={0} width={w} height={0.55} fill={BRAND.fy} />
                {Array.from({ length: 10 }, (_, i) => <rect key={i} x={(i * w) / 10} y={0.95} width={w / 10} height={0.85} fill={i % 2 ? '#ffffff' : BRAND.fy} />)}
                <rect x={0} y={1.8} width={w} height={0.14} fill={BRAND.fx} />
                <rect x={0.6} y={2.3} width={4.6} height={1.75} fill="#cfe9da" />
                {[2.1, 3.65].map((u) => <rect key={u} x={u} y={2.3} width={0.08} height={1.75} fill="#e8eee5" />)}
                <rect x={0.9} y={2.55} width={1.2} height={0.18} fill="#ffffff" opacity={0.7} />
                <rect x={5.9} y={2.1} width={1.5} height={2.0} fill="#9fb39f" />
                <rect x={6.62} y={2.1} width={0.06} height={2.0} fill="#cfd9cc" />
            </g>
            {/* ด้านข้าง: หน้าต่าง + โลโก้ */}
            <g transform={onX(x + w, y + d, h)}>
                <rect x={0} y={0} width={d} height={0.55} fill={BRAND.fx} />
                <rect x={0.9} y={1.5} width={3.2} height={1.3} fill="#d6e7dc" />
                <circle cx={5.2} cy={2.1} r={0.55} fill={BRAND.fx} />
            </g>
            {/* หลังคา: แอร์ + ป้ายชื่อ */}
            <Box x={x + 0.8} y={y + 0.8} z={h} w={1.4} d={1.2} h={0.6} c={STEEL} />
            <Box x={x + 2.6} y={y + 0.9} z={h} w={1.1} d={1.0} h={0.5} c={STEEL} />
            <Box x={x + 0.9} y={y + d - 1.2} z={h} w={6.2} d={0.4} h={1.4} c={BRAND} />
            <g transform={onY(x + 0.9, y + d - 0.8, h + 1.4)}>
                <circle cx={0.62} cy={0.7} r={0.42} fill="#ffffff" />
                <circle cx={0.62} cy={0.7} r={0.16} fill={BRAND.fy} />
                <text x={1.25} y={0.98} fontSize={0.78} fontWeight={600} fill="#fff">{name}</text>
            </g>
        </g>
    )
}

function Tree({ x, y, s = 1, tone = 1 }) {
    const [base, light, dark] = TREE_TONES[tone]
    const [bx, by] = P(x, y, 0)
    const [cx, cy] = P(x, y, 2.4 * s)
    const r = U * 1.05 * s
    return (
        <g>
            <ellipse cx={bx + 9 * s} cy={by + 2} rx={r * 1.15} ry={r * 0.5} fill="#14301c" opacity={0.1} />
            <line x1={bx} y1={by} x2={cx} y2={cy + 6} stroke="#8a7458" strokeWidth={3.2 * s} strokeLinecap="round" />
            <circle cx={cx + r * 0.18} cy={cy + r * 0.12} r={r} fill={dark} />
            <circle cx={cx} cy={cy} r={r * 0.95} fill={base} />
            <circle cx={cx - r * 0.32} cy={cy - r * 0.38} r={r * 0.5} fill={light} />
            <circle cx={cx - r * 0.45} cy={cy - r * 0.5} r={r * 0.16} fill="#ffffff" opacity={0.35} />
        </g>
    )
}

// เงาของกล่องบนพื้น (แดดจากซ้ายบน เงาทอดไปขวา)
function shadowPts(x, y, w, d, h) {
    const ox = h * 0.55, oy = h * 0.12
    return pts(P(x, y), P(x + w, y), P(x + w + ox, y + oy), P(x + w + ox, y + d + oy), P(x + ox, y + d + oy), P(x, y + d))
}
const Shadow = ({ x, y, w, d, h, o = 0.09 }) => <polygon points={shadowPts(x, y, w, d, h)} fill="#14301c" opacity={o} />

// อาคารรอบนอก
function Building({ f }) {
    const { x, y, w, d, h, tall } = f
    const c = BLD_TONES[f.tone]
    const floors = tall ? Math.floor((h - 1) / 2.2) : Math.max(1, Math.round(h / 1.5) - 1)
    const row = (len, op) => Array.from({ length: floors }, (_, i) => (
        <rect key={i} x={0.35} y={(tall ? 1.1 : 0.55) + i * (tall ? 2.2 : 1.5)} width={len - 0.7} height={tall ? 1.0 : 0.65} fill={c.win} opacity={op} />
    ))
    return (
        <g>
            <Box x={x} y={y} w={w} d={d} h={h} c={{ top: tall ? c.top : c.roof, fy: c.fy, fx: c.fx }} />
            <g transform={onY(x, y + d, h)}>
                {row(w, 1)}
                {!tall && <rect x={w * 0.55} y={h - 1.25} width={0.8} height={1.25} fill="#9fb39f" />}
            </g>
            <g transform={onX(x + w, y + d, h)}>{row(d, 0.85)}</g>
            {tall ? (
                <>
                    <Box x={x + 0.25} y={y + 0.25} z={h} w={w - 0.5} d={d - 0.5} h={0.35} c={{ top: '#f1f3ef', fy: '#dfe4dc', fx: '#cdd3ca' }} />
                    <Box x={x + w * 0.3} y={y + d * 0.3} z={h + 0.35} w={1.4} d={1.2} h={0.8} c={STEEL} />
                </>
            ) : (
                <Box x={x + w * 0.6} y={y + 0.5} z={h} w={0.9} d={0.9} h={0.5} c={STEEL} />
            )}
        </g>
    )
}

function Lamp({ x, y }) {
    const [ax, ay] = P(x, y, 0), [bx, by] = P(x, y, 3.6)
    return (
        <g>
            <ellipse cx={ax} cy={ay} rx={4} ry={2} fill="#14301c" opacity={0.12} />
            <line x1={ax} y1={ay} x2={bx} y2={by} stroke="#7d857b" strokeWidth={1.6} strokeLinecap="round" />
            <ellipse cx={bx} cy={by} rx={4.2} ry={2.4} fill="#f5f6f2" stroke="#7d857b" strokeWidth={1} />
        </g>
    )
}

function Containers() {
    return (
        <g>
            <Box x={2} y={8} w={7} d={2.4} h={2.4} c={BRAND} />
            <Box x={2} y={11} w={7} d={2.4} h={2.4} c={WHITE} />
            <Box x={2} y={11} z={2.4} w={7} d={2.4} h={2.4} c={BRAND} />
        </g>
    )
}

function Pallets() {
    return (
        <g>
            {[[9, 19], [11.2, 19], [9, 21.2]].map(([x, y], i) => (
                <g key={i}>
                    <Box x={x} y={y} w={1.8} d={1.8} h={0.25} c={STEEL} />
                    <Box x={x + 0.1} y={y + 0.1} z={0.25} w={1.6} d={1.6} h={1.3} c={KRAFT} />
                </g>
            ))}
        </g>
    )
}

// ---------- ยานพาหนะ: วาดในพิกัดของตัวรถเอง ----------
/* a = ตามแนวรถ (+ = ไปทางหัวรถ), b = ขวาง (+ = ฝั่งที่ผู้ชมเห็น), z = สูง
   ผู้ชมเห็นเสมอ: หลังคา + ด้านข้าง 1 ฝั่ง + หน้ารถ (วิ่งเข้าหา) หรือท้ายรถ (วิ่งออก) */
function frame(x, y, dir) {
    const alongX = dir[0] === 'x'
    const s = dir[1] === '+' ? 1 : -1
    const x0 = (a) => (alongX ? x : y) + s * a
    const seg = (a0, a1, b0, b1, z0, z1) => {
        const lo = Math.min(x0(a0), x0(a1)), hi = Math.max(x0(a0), x0(a1))
        return alongX
            ? { x: lo, y: y + b0, w: hi - lo, d: b1 - b0, z: z0, h: z1 - z0 }
            : { x: x + b0, y: lo, w: b1 - b0, d: hi - lo, z: z0, h: z1 - z0 }
    }
    const Wp = (a, b, z) => (alongX ? P(x0(a), y + b, z) : P(x + b, x0(a), z))
    const su = (a) => (alongX ? x0(a) : -x0(a))
    const eu = (b) => (alongX ? -(y + b) : x + b)
    return {
        alongX, s, seg, Wp, su,
        sideTf: (b) => (alongX ? onY(0, y + b + 0.01, 0) : onX(x + b + 0.01, 0, 0)),
        endTf: (a) => (alongX ? onX(x0(a) + 0.01, 0, 0) : onY(0, x0(a) + 0.01, 0)),
        sr: (a0, a1, z0, z1, p) => Rect(su(a0), su(a1), z0, z1, p),
        er: (b0, b1, z0, z1, p) => Rect(eu(b0), eu(b1), z0, z1, p),
    }
}

// รถหัวลากสีขาว + ตู้คอนเทนเนอร์เขียวบนหางพื้นเรียบสีดำ (6 เพลา)
const CAB = { top: '#ffffff', fy: '#f1f3f0', fx: '#d9dfd6' }
const CONT = { top: '#2fb466', fy: '#1f9652', fx: '#177c43' }
const CAB_GLASS = '#22313a'
const T_FRONT = 3.3
const T_REAR = -4.0
const T_AXLES = [2.85, 0.95, 0.1, -1.75, -2.6, -3.45]

function Truck({ x, y, dir, opacity = 1, onPick, selected }) {
    const f = frame(x, y, dir)
    const { s, seg, sr, er, su, Wp, alongX } = f

    const trailer = (
        <g key="tr">
            <Box {...seg(T_REAR, 1.6, -0.9, 0.9, 0.85, 1.12)} c={DARK} />
            <Box {...seg(T_REAR + 0.05, 1.55, -0.9, 0.9, 1.12, 3.4)} c={CONT} />
        </g>
    )
    // แผงลมบนหลังคาหัวลาก: ลาดขึ้นจากหน้ารถไปรับกับตู้
    const [wb, wf, wz0, wz1, ww] = [1.95, 3.05, 2.75, 3.3, 0.82]
    const cab = (
        <g key="cab">
            <Box {...seg(1.9, T_FRONT, -0.88, 0.88, 0.45, 2.75)} c={CAB} />
            {s < 0 && <polygon points={pts(Wp(wb, -ww, wz0), Wp(wb, ww, wz0), Wp(wb, ww, wz1), Wp(wb, -ww, wz1))} fill={CAB.fx} />}
            <polygon points={pts(Wp(wb, ww, wz0), Wp(wf, ww, wz0), Wp(wb, ww, wz1))} fill={alongX ? CAB.fy : CAB.fx} />
            <polygon points={pts(Wp(wb, -ww, wz1), Wp(wb, ww, wz1), Wp(wf, ww, wz0), Wp(wf, -ww, wz0))} fill="#fafbf9" />
        </g>
    )
    const endA = s > 0 ? T_FRONT : T_REAR
    const foot = seg(T_REAR - 0.1, T_FRONT + 0.15, -1.05, 1.05, 0, 0)

    return (
        <g opacity={opacity} className={onPick ? 'bl-pick' : undefined} style={onPick ? { cursor: 'pointer' } : undefined} onClick={onPick}>
            {selected && <Tile x={foot.x - 0.5} y={foot.y - 0.5} w={foot.w + 1} d={foot.d + 1} fill={BRAND.fy} opacity={0.22} />}
            <Tile x={foot.x + 0.3} y={foot.y + 0.3} w={foot.w} d={foot.d} fill="#14301c" opacity={0.13} />
            <Box {...seg(T_REAR + 0.1, T_FRONT - 0.2, -0.7, 0.7, 0.4, 0.85)} c={DARK} />
            {s > 0 ? [trailer, cab] : [cab, trailer]}

            {/* ด้านข้างตู้: ลอนเหล็ก ขอบบน-ล่าง มุมตู้ โลโก้ */}
            <g transform={f.sideTf(0.9)}>
                {sr(T_REAR + 0.05, 1.55, 1.12, 3.4, { fill: 'url(#bl-rib)' })}
                {sr(T_REAR + 0.05, 1.55, 3.26, 3.4, { fill: '#0f4a28', opacity: 0.35 })}
                {sr(T_REAR + 0.05, 1.55, 1.12, 1.24, { fill: '#0f4a28', opacity: 0.4 })}
                {[T_REAR + 0.05, 1.4].map((a) => (
                    <g key={a}>
                        {sr(a, a + 0.15, 3.24, 3.4, { fill: '#123d24' })}
                        {sr(a, a + 0.15, 1.12, 1.28, { fill: '#123d24' })}
                    </g>
                ))}
                <g transform={`translate(${su(-1.2)} -2.28)`}>
                    <circle cx={-2.02} cy={0} r={0.74} fill="#3cc97a" opacity={0.9} />
                    <g transform="translate(-2.6 -0.58) scale(0.0181)" fill="none" stroke="#fff" strokeWidth={6} strokeLinecap="round">
                        <path d="M14 48C14 34 28 40 30 31S42 16 48 16" />
                        <path d="M30 31C36 31 40 43 49 43" />
                        <circle cx={14} cy={48} r={5} fill="#16201a" stroke="none" />
                        <circle cx={48} cy={16} r={5} />
                        <circle cx={49} cy={43} r={5} />
                    </g>
                    <text x={-1.12} y={0.24} fontSize={0.66} fontWeight={700} fill="#14201a">Branch<tspan fill="#6cf2a6">Flow</tspan></text>
                </g>
                {/* ไฟข้างหาง + คานกันชนข้าง */}
                {[-3.6, -2.0, -0.4, 1.2].map((a) => <g key={a}>{sr(a, a + 0.1, 0.92, 1.02, { fill: '#f5a524' })}</g>)}
                {sr(-1.3, -0.25, 0.5, 0.78, { fill: 'none', stroke: '#1c201c', strokeWidth: 0.07 })}
                {sr(-0.85, -0.78, 0.5, 0.85, { fill: '#1c201c' })}
            </g>

            {/* ด้านข้างหัวลาก: หน้าต่าง ประตู มือจับ บันได ถังน้ำมัน */}
            <g transform={f.sideTf(0.88)}>
                {sr(2.45, 3.12, 1.8, 2.52, { fill: CAB_GLASS, rx: 0.06 })}
                {sr(2.02, 2.38, 1.9, 2.45, { fill: CAB_GLASS, rx: 0.05 })}
                {sr(2.5, 2.75, 2.15, 2.45, { fill: '#5a7f8c', opacity: 0.45 })}
                {sr(2.4, 3.2, 0.95, 2.6, { fill: 'none', stroke: '#c7cdc4', strokeWidth: 0.04 })}
                {sr(2.48, 2.66, 1.55, 1.62, { fill: '#7b837a' })}
                {sr(2.55, 3.05, 0.48, 0.56, { fill: '#2b302b' })}
                {sr(1.95, 3.25, 0.45, 0.62, { fill: '#e3e7e1' })}
                {sr(1.42, 1.86, 0.5, 0.86, { fill: '#cdd3ca', rx: 0.1 })}
            </g>

            {/* หน้ารถ หรือ ท้ายตู้ */}
            <g transform={f.endTf(endA)}>
                {s > 0 ? (
                    <>
                        {er(-0.8, 0.8, 1.95, 2.6, { fill: CAB_GLASS, rx: 0.06 })}
                        <path d={`M${f.alongX ? -(y - 0.6) : x - 0.6} -2.55 L${f.alongX ? -(y - 0.25) : x - 0.25} -2.55 L${f.alongX ? -(y - 0.55) : x - 0.55} -2.0 L${f.alongX ? -(y - 0.9) : x - 0.9} -2.0 Z`} fill="#6f97a5" opacity={0.4} />
                        {er(-0.84, 0.84, 2.6, 2.7, { fill: '#2b302b' })}
                        {[-0.3, 0.3].map((b) => <g key={b}>{er(b - 0.1, b + 0.1, 2.62, 2.72, { fill: '#fff6c9' })}</g>)}
                        {er(-0.62, 0.62, 0.9, 1.88, { fill: '#262b27', rx: 0.08 })}
                        {[1.1, 1.35, 1.6].map((z) => <g key={z}>{er(-0.55, 0.55, z, z + 0.07, { fill: '#454c46' })}</g>)}
                        {er(-0.86, -0.64, 0.82, 1.0, { fill: '#fff6c9', rx: 0.04 })}
                        {er(0.64, 0.86, 0.82, 1.0, { fill: '#fff6c9', rx: 0.04 })}
                        {er(-0.86, -0.78, 0.82, 1.0, { fill: '#f5a524' })}
                        {er(0.78, 0.86, 0.82, 1.0, { fill: '#f5a524' })}
                        {er(-0.5, 0.5, 0.5, 0.68, { fill: '#2b302b', rx: 0.05 })}
                    </>
                ) : (
                    <>
                        {er(-0.9, 0.9, 1.12, 3.4, { fill: 'url(#bl-rib-end)' })}
                        {er(-0.015, 0.015, 1.15, 3.35, { fill: '#0f4a28' })}
                        {[-0.65, -0.25, 0.25, 0.65].map((b) => <g key={b}>{er(b - 0.025, b + 0.025, 1.2, 3.3, { fill: '#c7cdc4' })}</g>)}
                        {er(-0.9, 0.9, 0.85, 1.12, { fill: '#262b26' })}
                        {er(-0.85, -0.6, 0.9, 1.06, { fill: '#e5484d', rx: 0.03 })}
                        {er(0.6, 0.85, 0.9, 1.06, { fill: '#e5484d', rx: 0.03 })}
                        {er(-0.8, 0.8, 0.45, 0.58, { fill: '#2b302b' })}
                    </>
                )}
            </g>

            {/* ล้อ */}
            <g transform={f.sideTf(0.93)}>
                {T_AXLES.map((a) => (
                    <g key={a}>
                        <circle cx={su(a)} cy={-0.44} r={0.44} fill="#1a1d1a" />
                        <circle cx={su(a)} cy={-0.44} r={0.24} fill="#b8c0b6" />
                        <circle cx={su(a)} cy={-0.44} r={0.09} fill="#5d655c" />
                    </g>
                ))}
            </g>
            {/* กระจกมองข้าง */}
            <Box {...seg(3.15, 3.28, 0.88, 1.1, 1.6, 2.35)} c={DARK} />
        </g>
    )
}

const CAR_COLORS = [
    { top: '#ffffff', fy: '#eef1ec', fx: '#d6dcd3' },
    { top: '#a9bcd0', fy: '#8ca3ba', fx: '#768da5' },
    { top: '#f6cf68', fy: '#e8b947', fx: '#cfa133' },
    { top: '#e6e9ec', fy: '#c6cbd0', fx: '#afb5bb' },
    { top: '#ef8a80', fy: '#e06c61', fx: '#c7574d' },
]
function Car({ x, y, dir, opacity = 1, color }) {
    const f = frame(x, y, dir)
    const { seg, sr, su } = f
    const foot = seg(-1.2, 1.2, -0.6, 0.6, 0, 0)
    return (
        <g opacity={opacity}>
            <Tile x={foot.x + 0.2} y={foot.y + 0.2} w={foot.w} d={foot.d} fill="#14301c" opacity={0.12} />
            <Box {...seg(-1.1, 1.1, -0.55, 0.55, 0.2, 0.72)} c={color} />
            <Box {...seg(-0.6, 0.45, -0.48, 0.48, 0.72, 1.15)} c={{ top: color.top, fy: '#33424b', fx: '#29363e' }} />
            <g transform={f.sideTf(0.56)}>
                {[-0.68, 0.68].map((a) => <circle key={a} cx={su(a)} cy={-0.22} r={0.21} fill="#1a1d1a" />)}
            </g>
        </g>
    )
}

// ---------- เส้นทาง + จำลองการจราจร ----------
/* ขับชิดซ้ายแบบไทย: ถนนแนวนอนที่ y=Y → ไปตะวันออกเลน Y+1 / ไปตะวันตกเลน Y+3
   ถนนแนวตั้งที่ x=X → ขึ้นเหนือเลน X+1 / ลงใต้เลน X+3
   รถส่งของวิ่งเป็นวง: ออกจากคลัง → ส่งของที่สาขา → กลับรถที่แยก → ถอยเข้าช่องโหลดของ (ไม่หันหัวกลับกลางถนน) */
const DOCK = { stop: 'dock' }
const BR = { stop: 'branch' }
const REV = { rev: true, stop: 'dock' }
const ROUTES = [
    {
        id: 'r1', kind: 'truck', speed: 4.6, start: 0, plate: '70-4821 กทม.', driver: 'สมชาย ใจดี', to: 'ladprao', load: 82,
        path: [[31.3, 22.1], [31.3, 27], [45, 27], [45, -13], [47, -13], [47, 12.5, BR], [47, 29], [31.3, 29], [31.3, 22.1, REV]],
    },
    {
        id: 'r2', kind: 'truck', speed: 4.4, start: 0.45, plate: '71-1937 กทม.', driver: 'วิชัย รักงาน', to: 'bangna', load: 64,
        path: [[23.3, 22.1], [23.3, 29], [7, 29, BR], [-21, 29], [-21, 27], [23.3, 27], [23.3, 22.1, REV]],
    },
    {
        id: 'r5', kind: 'truck', speed: 4.6, start: 0.6, plate: '70-5560 กทม.', driver: 'ประเสริฐ มั่นคง', to: 'bangphli', load: 91,
        path: [[27.3, 22.1], [27.3, 27], [77, 27], [77, 65.5, BR], [77, 95], [75, 95], [75, 29], [27.3, 29], [27.3, 22.1, REV]],
    },
    { id: 'r3', kind: 'truck', loop: true, pts: [[47, -44], [47, 130]], speed: 4.4, start: 0.7, plate: '72-0814 กทม.', driver: 'อำนาจ ศรีสุข', to: 'bangkhae', load: 73 },
    { id: 'r4', kind: 'truck', loop: true, pts: [[-46, 57], [146, 57]], speed: 4.4, start: 0.35, plate: '70-3378 กทม.', driver: 'สุรเชษฐ์ ทองดี', to: 'silom', load: 58 },
    { id: 'r6', kind: 'truck', loop: true, pts: [[75, 130], [75, -44]], speed: 4.6, start: 0.15, plate: '71-6602 กทม.', driver: 'ธนพล แก้วมณี', to: 'bangkapi', load: 67 },
    { id: 'r7', kind: 'truck', loop: true, pts: [[146, 29], [-46, 29]], speed: 4.2, start: 0.12, plate: '72-4415 กทม.', driver: 'กิตติ พรหมมา', to: 'pinklao', load: 79 },
    { id: 'r8', kind: 'truck', loop: true, pts: [[-46, -15], [146, -15]], speed: 4.5, start: 0.5, plate: '71-2290 กทม.', driver: 'ชัยวัฒน์ บุญมา', to: 'rama9', load: 61 },
    { id: 'c1', kind: 'car', loop: true, pts: [[146, 59], [-46, 59]], speed: 6.8, start: 0.2, color: 0 },
    { id: 'c6', kind: 'car', loop: true, pts: [[146, 59], [-46, 59]], speed: 6.8, start: 0.7, color: 3 },
    { id: 'c2', kind: 'car', loop: true, pts: [[-21, 130], [-21, -44]], speed: 7, start: 0.3, color: 1 },
    { id: 'c10', kind: 'car', loop: true, pts: [[-19, -44], [-19, 130]], speed: 6.6, start: 0.6, color: 0 },
    { id: 'c3', kind: 'car', loop: true, pts: [[13, 130], [13, 30.5]], speed: 6, start: 0.4, color: 4 },
    { id: 'c4', kind: 'car', loop: true, pts: [[107, -44], [107, 130]], speed: 7, start: 0.25, color: 3 },
    { id: 'c9', kind: 'car', loop: true, pts: [[105, 130], [105, -44]], speed: 7.2, start: 0.55, color: 4 },
    { id: 'c7', kind: 'car', loop: true, pts: [[-46, 93], [146, 93]], speed: 6.8, start: 0.1, color: 1 },
    { id: 'c8', kind: 'car', loop: true, pts: [[146, 95], [-46, 95]], speed: 6.4, start: 0.45, color: 2 },
    { id: 'c11', kind: 'car', loop: true, pts: [[146, -13], [-46, -13]], speed: 6.9, start: 0.8, color: 3 },
]
const routeById = Object.fromEntries(ROUTES.map((r) => [r.id, r]))
const TRUCK_ROUTES = ROUTES.filter((r) => r.kind === 'truck')
const dirOf = (dx, dy) => (Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'x+' : 'x-') : dy > 0 ? 'y+' : 'y-')
const FLIP = { 'x+': 'x-', 'x-': 'x+', 'y+': 'y-', 'y-': 'y+' }

// แปลงเส้นทางเป็นช่วง ๆ พร้อมระยะสะสม และจุดจอด (สาขา / คลัง / เปลี่ยนเกียร์ก่อนถอย)
const PATHS = Object.fromEntries(ROUTES.map((r) => {
    const nodes = r.loop ? r.pts.map(([x, y]) => [x, y, {}]) : r.path.map(([x, y, o]) => [x, y, o || {}])
    const segs = []
    let L = 0
    for (let i = 1; i < nodes.length; i++) {
        const [ax, ay] = nodes[i - 1], [bx, by, o] = nodes[i]
        const len = Math.hypot(bx - ax, by - ay)
        segs.push({ ax, ay, ux: (bx - ax) / len, uy: (by - ay) / len, len, from: L, rev: !!o.rev, stop: o.stop })
        L += len
    }
    // ก่อนเข้าช่วงถอย ต้องหยุดเปลี่ยนเกียร์แป๊บหนึ่ง
    segs.forEach((g, i) => { if (!g.stop && segs[i + 1] && segs[i + 1].rev !== g.rev) g.stop = 'gear' })
    const branchS = segs.find((g) => g.stop === 'branch')
    return [r.id, { segs, L, branchS: branchS ? branchS.from + branchS.len : null }]
}))
const WAIT = { branch: 3.2, dock: 2.6, gear: 0.5 }
const LEN = { truck: { front: 3.4, rear: 4.1 }, car: { front: 1.25, rear: 1.25 } }

function segAt(path, s) {
    const { segs } = path
    for (let i = 0; i < segs.length; i++) if (s <= segs[i].from + segs[i].len + 1e-6) return i
    return segs.length - 1
}
function poseOf(r, st) {
    const path = PATHS[r.id]
    const g = path.segs[segAt(path, st.s)]
    const u = Math.min(g.len, Math.max(0, st.s - g.from))
    const x = g.ax + g.ux * u, y = g.ay + g.uy * u
    const d = dirOf(g.ux, g.uy)
    return { x, y, hx: g.ux, hy: g.uy, dir: g.rev ? FLIP[d] : d, rev: g.rev }
}

function initTraffic() {
    return Object.fromEntries(ROUTES.map((r) => {
        const path = PATHS[r.id]
        const s0 = (r.start || 0) * path.L
        return [r.id, { s: s0, v: r.speed * 0.6, wait: r.loop ? 0 : r.start < 0.05 ? WAIT.dock : 0, waitKind: r.start < 0.05 ? 'dock' : null, arrivals: 0 }]
    }))
}

// เดินรถ 1 ก้าว: ชะลอก่อนเลี้ยว/จอด เว้นระยะกับคันหน้า ให้ทางรถที่ตัดผ่านแยก
function stepTraffic(state, dt) {
    const poses = Object.fromEntries(ROUTES.map((r) => [r.id, poseOf(r, state[r.id])]))
    ROUTES.forEach((r, ri) => {
        const st = state[r.id]
        const path = PATHS[r.id]
        if (st.wait > 0) {
            st.wait -= dt
            st.v = 0
            if (st.wait <= 0) {
                if (st.waitKind === 'dock') st.s = 0
                st.waitKind = null
                st.s += 0.01
            }
            return
        }
        const i = segAt(path, st.s)
        const g = path.segs[i]
        const segEnd = g.from + g.len
        let target = r.speed * (g.rev ? 0.35 : 1)
        // จุดจอดข้างหน้า
        let stopAt = null
        for (let j = i; j < path.segs.length; j++) if (path.segs[j].stop) { stopAt = path.segs[j].from + path.segs[j].len; break }
        if (stopAt != null) target = Math.min(target, Math.sqrt(2 * 2.4 * Math.max(0, stopAt - st.s)) + 0.15)
        // ทางโค้งข้างหน้า: ชะลอเหลือ ~ครึ่งหนึ่งตอนเลี้ยว
        const nx = path.segs[i + 1]
        if (nx && !g.stop && (nx.ux !== g.ux || nx.uy !== g.uy)) target = Math.min(target, r.speed * 0.45 + Math.sqrt(2 * 2.4 * Math.max(0, segEnd - st.s)))
        // คันหน้าในเลนเดียวกัน / รถที่กำลังตัดผ่านหน้า
        const me = poses[r.id]
        const myL = LEN[r.kind]
        ROUTES.forEach((o, oi) => {
            if (o === r) return
            const op = poses[o.id]
            const dx = op.x - me.x, dy = op.y - me.y
            const along = dx * me.hx + dy * me.hy
            if (along <= 0) return
            const lat = Math.abs(-dx * me.hy + dy * me.hx)
            const dot = op.hx * me.hx + op.hy * me.hy
            const oL = LEN[o.kind]
            if (dot > 0.7 && lat < 1.1) {
                const gap = along - myL.front - oL.rear - 1.2
                target = Math.min(target, Math.max(0, gap) * 1.3)
            } else if (Math.abs(dot) < 0.3 && ri > oi && !state[o.id].merging && lat < (o.kind === 'truck' ? 3.6 : 1.6) && along < myL.front + 2.6) {
                target = 0
            }
        })
        // ก่อนเลี้ยวเข้าเลนใหม่: ถ้ามีรถอยู่ตรงจุดเข้าเลน ให้รอจังหวะ
        const toEnd = segEnd - st.s
        st.merging = false
        if (nx && !nx.rev && !g.rev && toEnd < 7 && (nx.ux !== g.ux || nx.uy !== g.uy)) {
            const ex = g.ax + g.ux * g.len, ey = g.ay + g.uy * g.len
            ROUTES.forEach((o) => {
                if (o === r) return
                const op = poses[o.id]
                if (op.hx * nx.ux + op.hy * nx.uy < 0.7) return
                const dx = op.x - ex, dy = op.y - ey
                const lat = Math.abs(-dx * nx.uy + dy * nx.ux)
                const lon = dx * nx.ux + dy * nx.uy
                // รถที่จอดรออยู่หลังจุดเข้าเลนไม่ต้องรอ (กันรถติดกันเอง)
                const coming = lon > -(LEN[o.kind].front + myL.rear + 3) && (lon > -1 || state[o.id].v > 0.5)
                if (lat < 1.1 && coming && lon < myL.front + LEN[o.kind].rear + 1.5)
                {
                    target = Math.min(target, Math.max(0, toEnd - myL.front - 1) * 1.2)
                    st.merging = true
                }
            })
        }
        const k = target < st.v ? 6 : 2.2
        st.v += (target - st.v) * Math.min(1, dt * k)
        st.s += Math.max(0, st.v) * dt
        if (stopAt != null && st.s >= stopAt - 0.02) {
            st.s = stopAt
            st.v = 0
            const kind = path.segs[segAt(path, stopAt - 0.01)].stop
            st.wait = WAIT[kind]
            st.waitKind = kind
            if (kind === 'branch') st.arrivals += 1
        }
        if (r.loop && st.s >= path.L) st.s -= path.L
    })
}

// สถานะที่หน้าจอใช้: ตำแหน่ง ทิศ เฟส ETA
function snapshot(r, st) {
    const pose = poseOf(r, st)
    const path = PATHS[r.id]
    const base = { x: pose.x, y: pose.y, dir: pose.dir, arrivals: st.arrivals }
    if (r.loop) return { ...base, opacity: Math.min(1, Math.min(st.s, path.L - st.s) / 4), phase: 'transit', prog: st.s / path.L, rem: (path.L - st.s) / r.speed }
    const B = path.branchS
    const sp = r.speed * 0.8
    if (st.waitKind === 'dock') return { ...base, phase: 'loading', prog: 0, rem: st.wait + B / sp }
    if (st.waitKind === 'branch') return { ...base, phase: 'arrived', prog: 1, rem: 0 }
    if (st.s < B) return { ...base, phase: 'outbound', prog: st.s / B, rem: (B - st.s) / sp }
    return { ...base, phase: 'return', prog: (st.s - B) / (path.L - B), rem: (path.L - st.s) / sp }
}

// ---------- เนื้อหาแต่ละขั้น ----------
const STEPS = [
    {
        nav: 'ภาพรวม',
        eyebrow: 'ระบบเติมสินค้าและจัดส่งระหว่างสาขา',
        title: 'ส่งของถึงทุกสาขา ตรงเวลา ไม่ขาดสต็อก',
        body: 'ตั้งแต่สต็อกหน้าร้านลดลง จนรถส่งของถึงประตูสาขา ทุกขั้นตอนเชื่อมกันอัตโนมัติและติดตามได้แบบ real-time',
        cam: { at: [50, 42, 0], k: 0.6 },
    },
    {
        nav: 'สาขา',
        eyebrow: 'ขั้นที่ 1 · หน้าร้าน',
        title: 'สาขาขายของ สต็อกลดลงทันที',
        body: 'ยอดขายหน้าร้านตัดสต็อกอัตโนมัติ Dashboard สาขาเห็นสินค้าใกล้หมด ยอดขายรายวัน และของที่กำลังมา',
        chips: ['สต็อก real-time', 'ยอดขายรายวัน', 'สินค้าขายดี'],
        cam: { at: [7, 36.3, 2], k: 1.9 },
    },
    {
        nav: 'ระบบอัตโนมัติ',
        eyebrow: 'ขั้นที่ 2 · ศูนย์ควบคุม',
        title: 'ระบบร่างคำขอเติมให้เอง',
        body: 'เมื่อสต็อกต่ำกว่าจุดสั่งซื้อ BranchFlow ร่างคำขอเติมสินค้าให้ทันที สาขาแค่ตรวจ แก้จำนวน แล้วกดยืนยัน',
        chips: ['ร่างคำขออัตโนมัติ', 'แจ้งเตือนทันที', 'สั่งเองได้'],
        cam: { at: [30, 16, 6], k: 1.45 },
    },
    {
        nav: 'คลังกลาง',
        eyebrow: 'ขั้นที่ 3 · คลังกลาง',
        title: 'อนุมัติแล้วจัดรถให้อัตโนมัติ',
        body: 'อนุมัติปุ๊บตัดสต็อกคลังทันที จัดเที่ยวส่งหลายสาขาในรอบเดียว ระบบเทียบน้ำหนักกับความจุรถ แล้วเลือกรถและคนขับให้',
        chips: ['อนุมัติ / ตัดสต็อก', 'เช็กความจุรถ', 'จัดเที่ยวหลายสาขา'],
        cam: { at: [25, 16, 3], k: 1.7 },
    },
    {
        nav: 'จัดส่ง',
        eyebrow: 'ขั้นที่ 4 · บนถนน',
        title: 'ติดตามรถได้ทุกวินาที',
        body: 'คนขับกดออกเดินทาง ระบบคำนวณ ETA และส่งพิกัด GPS ขึ้นแผนที่ สาขาเห็นรถกำลังมาแบบ real-time',
        chips: ['GPS real-time', 'ETA อัตโนมัติ', 'นำทาง Google Maps'],
        cam: { follow: 'r1', k: 2.2 },
    },
    {
        nav: 'รับของ',
        eyebrow: 'ขั้นที่ 5 · ปลายทาง',
        title: 'สาขารับของและยืนยัน',
        body: 'ตรวจรับตามรายการ แจ้งของขาดหรือเสียหายได้ทันที สต็อกสาขาอัปเดตเอง ผู้บริหารเห็น KPI ของทั้งเครือข่าย',
        chips: ['% ส่งตรงเวลา', 'แจ้งของขาด / เสียหาย', 'KPI ผู้บริหาร'],
        cam: { at: [54, 13.3, 2], k: 1.9 },
    },
]
const HOTSPOTS = [
    { step: 1, at: [7, 36.3, SH + 4] },
    { step: 2, at: [40.5, 6.5, 16.5] },
    { step: 3, at: [25, 11, 9.5] },
    { step: 4, route: 'r1' },
    { step: 5, at: [55, 13.3, SH + 4] },
]

const reducedMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

// ป้ายบนฉาก: ขนาดคงที่บนจอไม่ว่ากล้องจะซูมเท่าไร
const Callout = ({ at, scale, children, w = 260 }) => {
    const [x, y] = P(...at)
    return (
        <g transform={`translate(${x} ${y}) scale(${1 / scale})`} style={{ pointerEvents: 'none' }}>
            <foreignObject x={-w / 2} y={-160} width={w} height={160}>
                <div className="flex h-full items-end justify-center pb-2">{children}</div>
            </foreignObject>
        </g>
    )
}

const stockTone = (v) => (v < 30 ? 'bg-danger' : v < 50 ? 'bg-warn' : 'bg-brand')
const minutes = (sec) => `${Math.max(1, Math.ceil(sec))} นาที`

function truckStatus(r, p) {
    const to = branchById[r.to]?.name
    if (p.phase === 'loading') return 'กำลังขึ้นของที่คลังกลาง'
    if (p.phase === 'arrived') return `ส่งของที่${to}`
    if (p.phase === 'return') return 'กำลังกลับคลังกลาง'
    return `กำลังไป${to}`
}

export default function Landing() {
    const wrapRef = useRef(null)
    const [step, setStep] = useState(0)
    const [focus, setFocus] = useState(null) // { type: 'branch' | 'truck', id }
    const [hover, setHover] = useState(null)
    const traffic = useRef(null)
    if (!traffic.current) traffic.current = initTraffic()
    const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight })
    const [t, setT] = useState(0)
    const cam = useRef(null)
    const live = useRef({ step, focus })
    live.current = { step, focus }

    const mobile = size.w < 768
    const base = mobile ? Math.max(size.h / 1900, size.w / 1100) : Math.min(size.w / 1650, size.h / 1020)

    const target = useCallback(
        (s, fc, time) => {
            let at, k, fx, fy
            if (fc) {
                if (fc.type === 'branch') { const b = branchById[fc.id]; at = mid(b, 2); k = 2 }
                else { const p = poseOf(routeById[fc.id], traffic.current[fc.id]); at = [p.x, p.y, 1.5]; k = 2.3 }
                fx = mobile ? size.w / 2 : size.w * 0.5
                fy = mobile ? size.h * 0.45 : size.h * 0.55
            } else {
                const c = STEPS[s].cam
                at = c.follow ? (() => { const p = poseOf(routeById[c.follow], traffic.current[c.follow]); return [p.x, p.y, 1.5] })() : c.at
                k = c.k
                fx = mobile ? size.w / 2 : size.w * (s === 0 ? 0.6 : 0.64)
                fy = mobile ? size.h * (s === 0 ? 0.4 : 0.36) : size.h * (s === 0 ? 0.53 : 0.48)
            }
            const [sx, sy] = P(...at)
            const kk = base * k * (mobile && (s > 0 || fc) ? 1.25 : 1)
            return { x: fx - sx * kk, y: fy - sy * kk, k: kk }
        },
        [base, mobile, size.w, size.h]
    )

    // วนเฟรม: เดินเวลา + เลื่อนกล้องเข้าหาเป้าหมายแบบนุ่ม ๆ
    useEffect(() => {
        let id
        let last = performance.now()
        const start = last
        const tick = (now) => {
            const dt = Math.min(0.05, (now - last) / 1000)
            last = now
            const time = reducedMotion ? 3 : (now - start) / 1000
            if (!reducedMotion) stepTraffic(traffic.current, dt)
            const tg = target(live.current.step, live.current.focus, time)
            if (!cam.current || reducedMotion) cam.current = tg
            else {
                const a = 1 - Math.exp(-dt * 4.2)
                cam.current = { x: cam.current.x + (tg.x - cam.current.x) * a, y: cam.current.y + (tg.y - cam.current.y) * a, k: cam.current.k + (tg.k - cam.current.k) * a }
            }
            setT(time)
            id = requestAnimationFrame(tick)
        }
        id = requestAnimationFrame(tick)
        return () => cancelAnimationFrame(id)
    }, [target])

    useEffect(() => {
        const onResize = () => setSize({ w: window.innerWidth, h: window.innerHeight })
        window.addEventListener('resize', onResize)
        return () => window.removeEventListener('resize', onResize)
    }, [])

    const goTo = useCallback((i) => { setFocus(null); setStep(i) }, [])
    const go = useCallback((delta) => { setFocus(null); setStep((s) => Math.min(STEPS.length - 1, Math.max(0, s + delta))) }, [])

    // เลื่อนเมาส์ / คีย์บอร์ด / ปัดจอ
    useEffect(() => {
        const el = wrapRef.current
        let lock = 0
        let touchY = null
        const onWheel = (e) => {
            if (Math.abs(e.deltaY) < 20) return
            const now = Date.now()
            if (now < lock) return
            lock = now + 900
            go(e.deltaY > 0 ? 1 : -1)
        }
        const onKey = (e) => {
            if (['ArrowRight', 'ArrowDown', 'PageDown'].includes(e.key)) { e.preventDefault(); go(1) }
            if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key)) { e.preventDefault(); go(-1) }
            if (e.key === 'Escape') setFocus(null)
        }
        const onTouchStart = (e) => { touchY = e.touches[0].clientY }
        const onTouchEnd = (e) => {
            if (touchY == null) return
            const dy = touchY - e.changedTouches[0].clientY
            if (Math.abs(dy) > 50) go(dy > 0 ? 1 : -1)
            touchY = null
        }
        el.addEventListener('wheel', onWheel, { passive: true })
        el.addEventListener('touchstart', onTouchStart, { passive: true })
        el.addEventListener('touchend', onTouchEnd, { passive: true })
        window.addEventListener('keydown', onKey)
        return () => {
            el.removeEventListener('wheel', onWheel)
            el.removeEventListener('touchstart', onTouchStart)
            el.removeEventListener('touchend', onTouchEnd)
            window.removeEventListener('keydown', onKey)
        }
    }, [go])

    // ตัวจัดการที่ไม่เปลี่ยน reference ให้ของในฉากคงที่เรียกใช้ได้
    const handlers = useRef({})
    handlers.current = { pick: setFocus, hover: setHover }

    // ของที่ไม่ขยับ: สร้างครั้งเดียว แล้วเรียงลำดับความลึกรวมกับรถทุกเฟรม
    const statics = useMemo(() => {
        const items = []
        items.push({ depth: 14, el: <Containers key="cont" /> })
        items.push({ depth: 36, el: <Warehouse key="wh" /> })
        items.push({ depth: 46, el: <Hub key="hub" /> })
        items.push({ depth: 31, el: <Pallets key="pal" /> })
        BRANCHES.forEach((b) => items.push({ depth: b.x + b.y + (SW + SD) / 2, el: <Shop key={b.id} b={b} on={handlers} /> }))
        TREES.forEach(([x, y, sz, tone]) => items.push({ depth: x + y, el: <Tree key={`t${x}-${y}`} x={x} y={y} s={sz} tone={tone} /> }))
        FILLERS.forEach((f, i) => items.push({ depth: f.x + f.y + (f.w + f.d) / 2, el: <Building key={`f${i}`} f={f} /> }))
        LAMPS.forEach(([x, y]) => items.push({ depth: x + y, el: <Lamp key={`l${x}-${y}`} x={x} y={y} /> }))
        items.push({ depth: 19.3 + 22.1, el: <Truck key="parked" x={19.3} y={22.1} dir="y+" /> })
        return items
    }, [])

    const ground = useMemo(() => (
        <g>
            <Box x={WORLD.x0} y={WORLD.y0} z={-1.6} w={WORLD.x1 - WORLD.x0} d={WORLD.y1 - WORLD.y0} h={1.6} c={{ top: '#e2ead9', fy: '#d2ddcc', fx: '#c1cfba' }} />
            {/* แปลงหญ้าเข้ม-อ่อนสลับ ให้พื้นมีมิติ */}
            {GRASS.map(([x, y, w, d, f], i) => <Tile key={`g${i}`} x={x} y={y} w={w} d={d} fill={f} />)}
            {/* เงาอาคาร */}
            <Shadow x={14} y={4} w={22} d={14} h={7} />
            <Shadow x={38.5} y={4} w={4} d={5} h={11} />
            <Shadow x={2} y={8} w={7} d={5.4} h={3.6} />
            {BRANCHES.map((b) => <Shadow key={b.id} x={b.x} y={b.y} w={SW} d={SD} h={SH + 0.8} />)}
            {FILLERS.map((f, i) => <Shadow key={`s${i}`} x={f.x} y={f.y} w={f.w} d={f.d} h={f.h} o={0.08} />)}
            {/* สวนสาธารณะ + บ่อน้ำ */}
            <Tile x={23} y={65} w={18} d={14} fill="#d8e7d1" />
            <g transform={onTop(0, 0, 0)}>
                <ellipse cx={POND.cx} cy={POND.cy} rx={POND.rx + 0.5} ry={POND.ry + 0.5} fill="#cfe2d8" />
                <ellipse cx={POND.cx} cy={POND.cy} rx={POND.rx} ry={POND.ry} fill="#bfe0e8" />
                <ellipse cx={POND.cx - 1.5} cy={POND.cy - 1} rx={2.2} ry={0.6} fill="#e3f3f6" opacity={0.8} />
                <path d="M23.5 70 C28 66 36 66 40.5 69.5" stroke="#eef3ea" strokeWidth={0.7} fill="none" />
                <path d="M24 78 C29 77 36 79 40.5 76" stroke="#eef3ea" strokeWidth={0.7} fill="none" />
            </g>
            {/* ทางเท้า + ผิวถนน + เส้นขอบ */}
            {ROADS.map((r, i) => <Tile key={`w${i}`} x={r.x - 0.7} y={r.y - 0.7} w={r.w + 1.4} d={r.d + 1.4} fill="#eef1ea" />)}
            {ROADS.map((r, i) => <Tile key={i} {...r} fill="#f9faf7" />)}
            <g transform={onTop(0, 0, 0)} stroke="#dfe5da" strokeWidth={0.1}>
                {ROADS.map((r, i) => r.w > r.d
                    ? <g key={i}><line x1={r.x} y1={r.y + 0.35} x2={r.x + r.w} y2={r.y + 0.35} /><line x1={r.x} y1={r.y + r.d - 0.35} x2={r.x + r.w} y2={r.y + r.d - 0.35} /></g>
                    : <g key={i}><line x1={r.x + 0.35} y1={r.y} x2={r.x + 0.35} y2={r.y + r.d} /><line x1={r.x + r.w - 0.35} y1={r.y} x2={r.x + r.w - 0.35} y2={r.y + r.d} /></g>)}
            </g>
            <Tile x={30} y={18} w={3} d={8} fill="#fbfcfa" />
            <Tile x={18} y={18} w={11} d={8} fill="#f3f5f1" />
            {BRANCHES.map((b) => <Tile key={b.id} x={b.park[0]} y={b.park[1]} w={b.park[2]} d={b.park[3]} fill="#f3f5f1" />)}
            {/* เส้นประกลางถนน + ทางม้าลาย */}
            <g transform={onTop(0, 0, 0)} stroke="#d5dcd1" strokeWidth={0.12} strokeDasharray="1.2 1">
                {ROADS.map((r, i) => r.w > r.d
                    ? <line key={i} x1={r.x} y1={r.y + r.d / 2} x2={r.x + r.w} y2={r.y + r.d / 2} />
                    : <line key={i} x1={r.x + r.w / 2} y1={r.y} x2={r.x + r.w / 2} y2={r.y + r.d} />)}
            </g>
            <g transform={onTop(0, 0, 0)} fill="#e6ebe3">
                {[[44, 30.4], [74, 30.4], [44, 60.4], [74, 60.4], [12, 60.4]].map(([x, y]) => (
                    <g key={`${x}-${y}`}>{[0, 0.8, 1.6, 2.4, 3.2].map((o) => <rect key={o} x={x + o + 0.1} y={y} width={0.45} height={1.4} />)}</g>
                ))}
            </g>
            <g transform={onTop(0, 0, 0)} stroke="#e1e7dd" strokeWidth={0.1}>
                {[19, 21.5, 24, 26.5].map((x) => <line key={x} x1={x + 1.6} y1={18.4} x2={x + 1.6} y2={25.6} />)}
            </g>
        </g>
    ), [])

    // ---------- สถานะของรถทุกคันในเฟรมนี้ ----------
    const samples = Object.fromEntries(ROUTES.map((r) => [r.id, snapshot(r, traffic.current[r.id])]))
    const vehicles = ROUTES.map((r) => {
        const p = samples[r.id]
        const el = r.kind === 'car'
            ? <Car key={r.id} {...p} color={CAR_COLORS[r.color]} />
            : <Truck key={r.id} {...p} selected={focus?.type === 'truck' && focus.id === r.id} onPick={() => setFocus({ type: 'truck', id: r.id })} />
        return { depth: p.x + p.y, el }
    })
    const scene = [...statics, ...vehicles].sort((a, b) => a.depth - b.depth)

    const c = cam.current || target(step, focus, t)
    const zoomRel = c.k / base
    const r1 = samples.r1
    const s = STEPS[step]
    const last = STEPS.length - 1


    // ข้อมูลการ์ดของสิ่งที่เลือก
    let focusCard = null
    if (focus?.type === 'branch') {
        const b = branchById[focus.id]
        const incoming = TRUCK_ROUTES.find((r) => r.to === b.id && ['loading', 'outbound'].includes(samples[r.id].phase))
        focusCard = (
            <>
                <div className="flex items-center gap-2.5">
                    <span className="grid size-9 place-items-center rounded-xl bg-brand-soft text-brand-ink"><Store size={18} /></span>
                    <div>
                        <div className="text-sm font-semibold">{b.name}</div>
                        <div className="text-[11px] text-muted">เปิดอยู่ · อัปเดตเมื่อสักครู่</div>
                    </div>
                </div>
                <div className="mt-3.5 flex items-center justify-between text-xs"><span className="text-muted">สต็อกรวม</span><span className="font-semibold tabular-nums">{b.stock}%</span></div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-soft"><div className={`bl-seg h-full rounded-full ${stockTone(b.stock)}`} style={{ width: `${b.stock}%` }} /></div>
                <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-xl bg-soft p-2.5"><div className="text-muted">ใกล้หมด</div><div className={`mt-0.5 text-base font-semibold ${b.low > 4 ? 'text-danger-ink' : ''}`}>{b.low} รายการ</div></div>
                    <div className="rounded-xl bg-soft p-2.5"><div className="text-muted">รอบส่งถัดไป</div><div className="mt-0.5 text-base font-semibold">{incoming ? minutes(samples[incoming.id].rem) : 'พรุ่งนี้'}</div></div>
                </div>
                {incoming && (
                    <button type="button" onClick={() => setFocus({ type: 'truck', id: incoming.id })} className="mt-2.5 flex w-full items-center gap-2 rounded-xl border border-line px-3 py-2 text-left text-xs transition-colors hover:bg-soft">
                        <TruckIcon size={15} className="text-brand" /> <span className="flex-1">รถ {incoming.plate} กำลังมา</span> <ArrowRight size={14} />
                    </button>
                )}
            </>
        )
    } else if (focus?.type === 'truck') {
        const r = routeById[focus.id]
        const p = samples[r.id]
        focusCard = (
            <>
                <div className="flex items-center gap-2.5">
                    <span className="grid size-9 place-items-center rounded-xl bg-brand-soft text-brand-ink"><TruckIcon size={18} /></span>
                    <div>
                        <div className="text-sm font-semibold">{r.plate}</div>
                        <div className="text-[11px] text-muted">คนขับ {r.driver}</div>
                    </div>
                </div>
                <div className="mt-3.5 flex items-center gap-2 text-xs">
                    <span className="relative grid size-4 place-items-center"><span className="bl-truck-pulse" /><span className="size-1.5 rounded-full bg-brand" /></span>
                    <span className="font-medium">{truckStatus(r, p)}</span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-soft"><div className="h-full rounded-full bg-brand" style={{ width: `${Math.round(p.prog * 100)}%` }} /></div>
                <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-xl bg-soft p-2.5"><div className="text-muted">ETA</div><div className="mt-0.5 text-base font-semibold">{p.phase === 'arrived' ? 'ถึงแล้ว' : minutes(p.rem)}</div></div>
                    <div className="rounded-xl bg-soft p-2.5"><div className="text-muted">บรรทุก</div><div className="mt-0.5 text-base font-semibold">{r.load}%</div></div>
                </div>
            </>
        )
    }

    const svgCommon = { className: 'absolute inset-0 size-full', width: size.w, height: size.h, viewBox: `0 0 ${size.w} ${size.h}` }
    const camTf = `translate(${c.x} ${c.y}) scale(${c.k})`

    return (
        <div ref={wrapRef} className="fixed inset-0 overflow-hidden bg-[#eef1ec] select-none" style={{ touchAction: 'none' }}>
            <div aria-hidden className="absolute inset-0 bg-[radial-gradient(120%_80%_at_60%_40%,#eef3ea_0%,#e4ebdf_60%,#d8e1d2_100%)]" />

            {/* ฉากหลัก */}
            <svg {...svgCommon} role="img" aria-label="ภาพจำลองคลังกลาง รถขนส่ง และสาขาของ BranchFlow" fontFamily="'IBM Plex Sans Thai', system-ui, sans-serif">
                <defs>
                    <pattern id="bl-rib" width="0.26" height="10" patternUnits="userSpaceOnUse">
                        <rect x="0.18" width="0.08" height="10" fill="#0b3b20" opacity="0.28" />
                        <rect x="0.02" width="0.05" height="10" fill="#ffffff" opacity="0.08" />
                    </pattern>
                    <pattern id="bl-rib-end" width="0.22" height="10" patternUnits="userSpaceOnUse">
                        <rect width="0.22" height="10" fill="#1b8a4c" />
                        <rect x="0.15" width="0.07" height="10" fill="#0b3b20" opacity="0.3" />
                    </pattern>
                </defs>
                <g transform={camTf}>
                    {ground}
                    {scene.map((it) => it.el)}
                    {step === 2 && !focus && (() => {
                        const a = P(7, 36.3, SH + 2), b = P(40.5, 6.5, 13), m = [(a[0] + b[0]) / 2 - 40, Math.min(a[1], b[1]) - 120]
                        return <path className="bl-dash" d={`M${a[0]},${a[1]} Q${m[0]},${m[1]} ${b[0]},${b[1]}`} fill="none" stroke={BRAND.fy} strokeWidth={2.5 / zoomRel * 1.6} strokeDasharray="10 8" strokeLinecap="round" />
                    })()}
                    {[0, 700, 1400].map((d) => {
                        const [x, y] = P(40.5, 6.5, 14)
                        return <circle key={d} className="bl-ring" style={{ '--d': `${d}ms` }} cx={x} cy={y} r={6} fill="none" stroke={BRAND.fy} strokeWidth={1.2} />
                    })}
                </g>
            </svg>

            {/* ชั้นป้ายและจุดกด (ไม่โดนความมืด) */}
            <svg {...svgCommon} style={{ pointerEvents: 'none' }} fontFamily="'IBM Plex Sans Thai', system-ui, sans-serif">
                <g transform={camTf}>
                    {BRANCHES.filter((b) => zoomRel >= 1.3 || hover === b.id || focus?.id === b.id).map((b) => (
                        <Callout key={b.id} at={mid(b, SH + 2.2)} scale={c.k} w={160}>
                            <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium shadow-[0_2px_8px_rgba(20,22,20,0.12)] ${hover === b.id || focus?.id === b.id ? 'bg-ink text-white' : 'bg-white/90 text-ink'}`}>{b.name}</span>
                        </Callout>
                    ))}

                    {/* รถถึงสาขา: เด้งป้ายรับของ */}
                    {TRUCK_ROUTES.filter((r) => samples[r.id].phase === 'arrived').map((r) => {
                        const b = branchById[r.to]
                        return (
                            <Callout key={`${r.id}-${samples[r.id].arrivals}`} at={mid(b, SH + 4.6)} scale={c.k} w={200}>
                                <span className="bl-pop flex items-center gap-1.5 rounded-full bg-brand py-1 pr-3 pl-1.5 text-xs font-medium text-white shadow-[0_8px_20px_rgba(34,164,93,0.35)]">
                                    <span className="grid size-5 place-items-center rounded-full bg-white/25">
                                        <svg className="bl-check-pop" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                                    </span>
                                    รับของแล้ว +{18 + ((samples[r.id].arrivals * 7) % 13)} รายการ
                                </span>
                            </Callout>
                        )
                    })}

                    {!focus && step === 1 && (
                        <Callout at={[7, 36.3, SH + 4.4]} scale={c.k}>
                            <div className="bl-pop w-[220px] rounded-2xl bg-white p-3 text-left shadow-[0_12px_32px_rgba(20,22,20,0.16)]">
                                <div className="flex items-center justify-between text-xs"><span className="font-medium">น้ำดื่ม 600ml</span><span className="text-danger-ink">12 / 80</span></div>
                                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-soft"><div className="bl-drain h-full rounded-full bg-danger" /></div>
                                <div className="mt-1.5 text-[11px] text-muted">ต่ำกว่าจุดสั่งซื้อ · ขายวันนี้ 68 ขวด</div>
                            </div>
                        </Callout>
                    )}
                    {!focus && step === 2 && (
                        <Callout at={[40.5, 6.5, 17.5]} scale={c.k}>
                            <div className="bl-pop w-[230px] rounded-2xl bg-white p-3 text-left shadow-[0_12px_32px_rgba(20,22,20,0.16)]">
                                <div className="text-[11px] text-muted">คำขอ #1042 · สาขาบางนา</div>
                                <div className="mt-0.5 text-sm font-semibold">ร่างคำขอเติมอัตโนมัติ</div>
                                <div className="mt-2 flex gap-1.5 text-[11px]"><span className="rounded-full bg-brand-soft px-2 py-0.5 text-brand-ink">8 รายการ</span><span className="rounded-full bg-warn-soft px-2 py-0.5 text-warn-ink">รอสาขายืนยัน</span></div>
                            </div>
                        </Callout>
                    )}
                    {!focus && step === 3 && (
                        <Callout at={[25, 11, 10]} scale={c.k}>
                            <div className="bl-pop w-[240px] rounded-2xl bg-white p-3 text-left shadow-[0_12px_32px_rgba(20,22,20,0.16)]">
                                <div className="flex items-center justify-between text-[11px] text-muted"><span>เที่ยว T-208 · 3 สาขา</span><span className="text-brand-ink">อนุมัติแล้ว</span></div>
                                <div className="mt-1 text-sm font-semibold">น้ำหนักรวม 4.1 / 5 ตัน</div>
                                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-soft"><div className="bl-seg h-full w-[82%] rounded-full bg-brand" /></div>
                            </div>
                        </Callout>
                    )}
                    {!focus && step === 4 && (
                        <Callout at={[r1.x, r1.y, 4.6]} scale={c.k}>
                            <div className="bl-pop flex items-center gap-2 rounded-full bg-ink py-1.5 pr-3.5 pl-2 text-xs text-white shadow-[0_12px_32px_rgba(20,22,20,0.25)]">
                                <span className="relative grid size-5 place-items-center"><span className="bl-truck-pulse" /><span className="size-2 rounded-full bg-brand" /></span>
                                <span>{truckStatus(routeById.r1, r1)}{r1.phase === 'outbound' ? ` · ETA ${minutes(r1.rem)}` : ''}</span>
                            </div>
                        </Callout>
                    )}
                    {!focus && step === 5 && r1.phase !== 'arrived' && (
                        <Callout at={[55, 13.3, SH + 4.4]} scale={c.k}>
                            <div className="bl-pop flex items-center gap-2.5 rounded-2xl bg-white p-3 pr-4 text-left shadow-[0_12px_32px_rgba(20,22,20,0.16)]">
                                <span className="grid size-8 place-items-center rounded-full bg-brand text-white">
                                    <svg className="bl-check-pop" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                                </span>
                                <span><span className="block text-sm font-semibold">รับครบ 24 รายการ</span><span className="block text-[11px] text-muted">ส่งตรงเวลา · สต็อกอัปเดตแล้ว</span></span>
                            </div>
                        </Callout>
                    )}

                    {/* จุดกดตามขั้นตอน */}
                    {!focus && HOTSPOTS.filter((h) => h.step !== step).map((h) => {
                        const at = h.route ? [r1.x, r1.y, 4.6] : h.at
                        const [x, y] = P(...at)
                        return (
                            <g key={h.step} transform={`translate(${x} ${y}) scale(${1 / c.k})`} style={{ pointerEvents: 'auto', cursor: 'pointer' }} onClick={() => goTo(h.step)} role="button" aria-label={STEPS[h.step].nav}>
                                <circle className="bl-ring" r={11} fill="none" stroke={BRAND.fy} strokeWidth={2} />
                                <circle r={11} fill="#fff" stroke={BRAND.fy} strokeWidth={2} />
                                <text y={4} textAnchor="middle" fontSize={11} fontWeight={600} fill={INK}>{h.step}</text>
                            </g>
                        )
                    })}
                </g>
            </svg>

            {/* แถบบน */}
            <header className="absolute inset-x-0 top-0 z-10 flex items-center justify-between gap-3 p-3 sm:p-5">
                <button type="button" onClick={() => goTo(0)} className="flex items-center gap-2 rounded-full bg-white/85 py-1.5 pr-4 pl-1.5 shadow-[0_2px_12px_rgba(20,22,20,0.08)] backdrop-blur">
                    <LogoMark size={32} className="rounded-full" />
                    <Wordmark className="text-base" />
                </button>
                <nav className="hidden items-center gap-1 rounded-full bg-white/85 p-1 shadow-[0_2px_12px_rgba(20,22,20,0.08)] backdrop-blur lg:flex">
                    {STEPS.map((st, i) => (
                        <button key={st.nav} type="button" onClick={() => goTo(i)} className={`rounded-full px-3.5 py-1.5 text-sm transition-colors ${i === step && !focus ? 'bg-ink text-white' : 'text-muted hover:text-ink'}`}>{st.nav}</button>
                    ))}
                </nav>
                <div className="flex items-center gap-2">
                    <Link to="/login" className="flex h-11 items-center gap-2 rounded-full bg-brand px-4 text-sm font-semibold text-white shadow-[0_6px_18px_rgba(34,164,93,0.35)] transition-colors hover:bg-brand-ink sm:px-5">
                        <LogIn size={17} /> <span className="hidden sm:inline">เข้าสู่ระบบ</span>
                    </Link>
                </div>
            </header>

            {/* การ์ดของสิ่งที่เลือกบนฉาก */}
            {focusCard && (
                <aside key={`${focus.type}-${focus.id}`} className="bl-pop absolute inset-x-3 top-[72px] z-10 rounded-3xl bg-white/95 p-4 shadow-[0_24px_60px_rgba(20,22,20,0.16)] backdrop-blur sm:inset-x-auto sm:top-24 sm:right-6 sm:w-[300px] sm:p-5">
                    <button type="button" onClick={() => setFocus(null)} aria-label="ปิด" className="absolute top-3 right-3 grid size-8 place-items-center rounded-full text-muted transition-colors hover:bg-soft hover:text-ink"><X size={16} /></button>
                    {focusCard}
                </aside>
            )}

            {/* การ์ดเนื้อหา */}
            <section className={`absolute inset-x-3 bottom-3 z-10 sm:inset-x-auto sm:bottom-6 sm:left-6 sm:w-[420px] ${focus && mobile ? 'hidden' : ''}`}>
                <div className="rounded-[28px] bg-white/95 p-5 shadow-[0_24px_60px_rgba(20,22,20,0.14)] backdrop-blur sm:p-7">
                    <div key={step}>
                        <p className="bl-rise text-xs font-medium text-brand-ink">{s.eyebrow}</p>
                        <h1 className={`bl-rise mt-1.5 leading-tight font-semibold text-balance text-ink ${step === 0 ? 'text-[26px] sm:text-[32px]' : 'text-[22px] sm:text-[26px]'}`} style={{ '--d': '60ms' }}>
                            {step === 0 ? <>BranchFlow —<br />ส่งของถึงทุกสาขา<br />ตรงเวลา ไม่ขาดสต็อก</> : s.title}
                        </h1>
                        <p className="bl-rise mt-2.5 text-sm leading-relaxed text-muted" style={{ '--d': '120ms' }}>{s.body}</p>
                        {s.chips && (
                            <div className="bl-rise mt-3.5 flex flex-wrap gap-1.5" style={{ '--d': '180ms' }}>
                                {s.chips.map((ch) => <span key={ch} className="rounded-full bg-brand-soft px-2.5 py-1 text-xs text-brand-ink">{ch}</span>)}
                            </div>
                        )}
                    </div>

                    <div className="mt-5 flex items-center gap-2">
                        {step === 0 ? (
                            <>
                                <button type="button" onClick={() => goTo(1)} className="flex h-11 items-center gap-2 rounded-full bg-ink px-5 text-sm font-semibold text-white transition-colors hover:bg-black">
                                    ดูการทำงาน <ArrowRight size={16} />
                                </button>
                                <Link to="/login" className="flex h-11 items-center rounded-full border border-line px-5 text-sm font-medium text-ink transition-colors hover:bg-soft">เข้าสู่ระบบ</Link>
                            </>
                        ) : (
                            <>
                                <button type="button" onClick={() => go(-1)} aria-label="ขั้นก่อนหน้า" className="grid size-11 place-items-center rounded-full border border-line text-ink transition-colors hover:bg-soft"><ArrowLeft size={18} /></button>
                                {step < last ? (
                                    <button type="button" onClick={() => go(1)} className="flex h-11 items-center gap-2 rounded-full bg-ink px-5 text-sm font-semibold text-white transition-colors hover:bg-black">
                                        ขั้นต่อไป <ArrowRight size={16} />
                                    </button>
                                ) : (
                                    <Link to="/login" className="flex h-11 items-center gap-2 rounded-full bg-brand px-5 text-sm font-semibold text-white transition-colors hover:bg-brand-ink">
                                        <LogIn size={16} /> เริ่มใช้งาน
                                    </Link>
                                )}
                            </>
                        )}
                    </div>

                    <div className="mt-5 flex items-center gap-3">
                        <span className="text-xs font-medium text-ink tabular-nums">{String(step).padStart(2, '0')}<span className="text-faint"> / {String(last).padStart(2, '0')}</span></span>
                        <div className="flex flex-1 gap-1">
                            {STEPS.map((st, i) => (
                                <button key={st.nav} type="button" onClick={() => goTo(i)} aria-label={st.nav} className="group flex-1 py-2">
                                    <span className={`block h-1 rounded-full transition-colors ${i <= step ? 'bg-brand' : 'bg-line group-hover:bg-faint'}`} />
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            </section>

            {/* คำแนะนำการใช้งาน */}
            <div className="pointer-events-none absolute right-6 bottom-6 z-10 hidden flex-col items-end gap-2 sm:flex">
                {step === 0 && !focus && (
                    <div className="bl-rise flex items-center gap-2 rounded-full bg-white/85 px-4 py-2 text-xs text-muted shadow-[0_2px_12px_rgba(20,22,20,0.08)] backdrop-blur" style={{ '--d': '800ms' }}>
                        <MousePointer2 size={14} /> เลื่อนเมาส์เพื่อดูแต่ละขั้น · กดที่สาขาหรือรถเพื่อดูข้อมูล
                    </div>
                )}
            </div>
        </div>
    )
}
