import { useLayoutEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, ClipboardCheck, MapPin, PackageCheck, Route, TrendingDown } from 'lucide-react'
import LandingTruck from '../components/LandingTruck'
import '@fontsource/anton/latin-400.css'
import '@fontsource/kanit/thai-700.css'
import '@fontsource/jetbrains-mono/latin-400.css'
import LandingDrive from './LandingDrive'
import './Landing.css'

/* =====================================================================
   หน้าแรกก่อนเข้าสู่ระบบ
   1. LandingDrive: รถออกวิ่งยามเย็น (หน้าจอแรก)
   2. ขั้นตอนการทำงาน: รถคันเดิมวิ่งเข้าเมืองตอนค่ำ แล้วเลื่อน = การ์ดเข้ามาจากขวา
      ตัวอักษรยักษ์เลื่อนผ่านหลังรถ
   ===================================================================== */

const STEPS = [
    [TrendingDown, 'เติมสต็อก', 'อัตโนมัติ', 'ยอดขายตัดสต็อกให้ทันที พอเหลือน้อย ระบบร่างคำขอเติมรอไว้ สาขาแค่ตรวจแล้วกดยืนยัน'],
    [ClipboardCheck, 'อนุมัติ', 'และจัดสรร', 'คลังกลางอนุมัติแล้วจองสต็อกทันที ถ้าของไม่พอ ระบบเสนอวิธีแบ่งให้แต่ละสาขา'],
    [Route, 'จัดเที่ยวส่ง', 'หลายสาขา', 'รวมหลายสาขาไว้ในเที่ยวเดียว ตรวจน้ำหนักเทียบความจุรถ และเลือกรถประจำของคนขับให้'],
    [MapPin, 'ติดตามรถ', 'แบบเรียลไทม์', 'คนขับแชร์ตำแหน่งจากมือถือ คลังและสาขาเห็นรถบนแผนที่ พร้อมเวลาที่คาดว่าจะถึง'],
    [PackageCheck, 'นับและรับของ', 'ที่ปลายทาง', 'สาขานับของจริงก่อนยืนยันรับ ของขาดหรือเสียหายแจ้งได้ทันที แล้วสต็อกอัปเดตตาม'],
]

const PAUSE = 0.12 // หยุดพักหลังรถจอด ก่อนแถบเริ่มเลื่อน (จำนวนจอ)
const TAIL = 0.25 // ที่ว่างด้านขวาหลังการ์ดใบสุดท้าย (สัดส่วนความกว้างจอ)
const WHEEL_R = 0.0278 // รัศมีล้อรวมยาง เทียบความกว้างรถ

const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v))
const easeOut = (v) => 1 - (1 - v) ** 3

// บรรทัดหัวข้อที่เลื่อนขึ้นมาจากหลังขอบล่างของบรรทัด (i = ลำดับ)
const Line = ({ i, children }) => (
    <span className="ld-line" style={{ '--i': i }}><span>{children}</span></span>
)

export default function Landing() {
    const track = useRef(null)
    const scene = useRef(null)
    const truck = useRef(null)
    const giant = useRef(null)
    const strip = useRef(null)
    const city = useRef(null)
    const lamps = useRef(null)
    const speed = useRef(null)
    const goToSteps = useRef(null)

    // layout effect: ต้องหยุดลูปพร้อมกับตอนถอดหน้าออก ไม่อย่างนั้นเฟรมสุดท้ายจะอ้าง ref ที่หายไปแล้ว
    useLayoutEffect(() => {
        const wheels = [...truck.current.querySelectorAll('.dr-rim')]
        const letters = [...giant.current.children]
        const lines = [...strip.current.querySelectorAll('.ld-line > span')]
        const cards = [...strip.current.querySelectorAll('.ld-card')]
        const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
        // ให้ทุกเส้นในไอคอนยาว 1 หน่วยเท่ากัน จะได้วาดพร้อมกันด้วย --draw
        cards.forEach((c) => c.querySelectorAll('.ld-icon > *').forEach((el) => el.setAttribute('pathLength', '1')))
        const m = {} // ขนาดที่วัดได้ล่าสุด

        // ---------- วัดขนาด ----------
        const layout = () => {
            const vw = scene.current.clientWidth
            const vh = scene.current.clientHeight
            m.vw = vw
            m.vh = vh
            m.strip = strip.current.offsetWidth
            m.giant = giant.current.offsetWidth
            m.cards = cards.map((c) => c.offsetLeft)
            m.letters = letters.map((l) => l.offsetLeft)
            m.truck = truck.current.offsetWidth
            m.tiles = [city, lamps].map((r) => parseFloat(getComputedStyle(r.current).getPropertyValue('--tile')))
            m.a = PAUSE * vh
            m.b = ((m.strip + TAIL * vw) / vw) * 1.1 * vh
            track.current.style.height = `${vh + m.a + m.b}px`
        }

        // ---------- วาดทุกอย่างตามตำแหน่งเลื่อน (y = 0 คือฉากเริ่มติดจอ) ----------
        const draw = (y, v) => {
            const r = clamp((y - m.a) / m.b)
            const x = m.vw - r * (m.strip + TAIL * m.vw)
            // รถวิ่งเข้ามาจอดระหว่างที่ฉากเลื่อนขึ้นจอ จากนั้นล้อหมุนตามการเลื่อน
            const come = still ? 1 : easeOut(clamp((y + m.vh * 0.75) / (m.vh * 0.75)))
            const tx = (come - 1) * m.truck * 1.3
            truck.current.style.transform = `translate3d(${tx}px,0,0)`
            const deg = still ? 0 : ((tx + Math.max(0, y) * 0.9) / (m.truck * WHEEL_R)) * (180 / Math.PI)
            wheels.forEach((w) => { w.style.transform = `rotate(${deg}deg)` })
            strip.current.style.transform = `translate3d(${x}px,0,0)`
            // เมืองไกลเลื่อนช้า เสาไฟใกล้เลื่อนเร็ว
            ;[city, lamps].forEach((r2, i) => {
                const go = still ? 0 : Math.max(0, y + m.vh) * [0.1, 0.55][i]
                r2.current.style.transform = `translate3d(${-(go % m.tiles[i])}px,0,0)`
            })
            // ตัวอักษรยักษ์: เอนตามความเร็วเลื่อน และผุดขึ้นจากหลังแถบดำทีละตัว
            const gx = m.vw - r * (m.giant + m.vw)
            const skew = still ? 0 : clamp(v / 3200, -1, 1) * 9
            giant.current.style.transform = `translate3d(${gx}px,0,0) skewX(${skew}deg)`
            letters.forEach((l, i) => {
                const p = still ? 1 : easeOut(clamp((1 - (gx + m.letters[i]) / m.vw) / 0.38))
                l.style.transform = `translateY(${(1 - p) * 105}%)`
            })
            // หัวข้อบนแถบดำ: ขึ้นทีละบรรทัดระหว่างเลื่อนเข้ามา
            lines.forEach((l, i) => {
                const p = still ? 1 : easeOut(clamp((0.92 - x / m.vw - i * 0.1) / 0.45))
                l.style.transform = `translateY(${(1 - p) * 110}%)`
            })
            cards.forEach((c, i) => {
                const s = clamp((0.98 - (x + m.cards[i]) / m.vw) / 0.3, -0.4, 1.6)
                c.style.setProperty('--s', `${s * 100}%`)
                c.style.setProperty('--draw', still ? 1 : clamp(s / 0.9)) // วาดไอคอน
                c.style.setProperty('--leg', still ? 1 : clamp((s - 0.5) / 0.75)) // เส้นทางไปขั้นถัดไป
            })
            scene.current.style.setProperty('--road', `${still ? 0 : -(y * 0.9)}px`)
            scene.current.classList.toggle('is-settled', y >= -m.vh * 0.05)
        }
        const showSpeed = (pxPerSec) => {
            const text = `${String(Math.min(99, Math.round(Math.abs(pxPerSec) / 32))).padStart(2, '0')} KM/H`
            if (speed.current.textContent !== text) speed.current.textContent = text
        }

        layout()

        // ---------- วนเฟรม ----------
        let id
        let last = performance.now()
        const where = () => -track.current.getBoundingClientRect().top
        let lastY = where()
        let v = 0
        const tick = (now) => {
            id = requestAnimationFrame(tick)
            const dt = Math.max(1, now - last)
            last = now
            const y = where()
            v += (((y - lastY) / dt) * 1000 - v) * (1 - Math.pow(0.88, dt / 16.7))
            lastY = y
            draw(y, v)
            showSpeed(v)
        }
        id = requestAnimationFrame(tick)

        // ฟอนต์โหลดเสร็จหรือจอเปลี่ยนขนาด → ความกว้างเปลี่ยน ต้องวัดใหม่
        const ro = new ResizeObserver(layout)
        ;[scene.current, strip.current, giant.current].forEach((el) => ro.observe(el))

        goToSteps.current = () => {
            const r = (m.vw * 0.94) / (m.strip + TAIL * m.vw) // หัวข้ออยู่ชิดซ้ายพอดี
            window.scrollTo({ top: window.scrollY + track.current.getBoundingClientRect().top + m.a + r * m.b, behavior: still ? 'auto' : 'smooth' })
        }

        return () => {
            cancelAnimationFrame(id)
            ro.disconnect()
        }
    }, [])

    return (
        <main className="ld-page">
            <LandingDrive onSteps={() => goToSteps.current?.()} />
            <div ref={track} className="ld-track">
                <div ref={scene} className="ld-scene">
                    <div className="ld-night" aria-hidden="true" />
                    <div ref={giant} className="ld-giant" aria-hidden="true">{[...'BRANCHFLOW'].map((c, i) => <span key={i}>{c}</span>)}</div>
                    <div ref={city} className="dr-layer ld-city" aria-hidden="true" />
                    <div ref={lamps} className="dr-layer ld-lamps" aria-hidden="true" />
                    <div className="ld-wet" aria-hidden="true" />
                    <div ref={truck} className="ld-truck" aria-hidden="true"><LandingTruck /></div>
                    <div ref={speed} className="ld-speed" aria-hidden="true">00 KM/H</div>

                    <div className="ld-band">
                        <div className="ld-road" aria-hidden="true" />
                        <div ref={strip} className="ld-strip">
                            <div className="ld-lead">
                                <h2><Line i={0}>เติมของ จัดรถ</Line><Line i={1}>ติดตาม รับของ</Line><Line i={2}><em>จบในระบบเดียว</em></Line></h2>
                                <div className="ld-copy">
                                    <p>สาขาขายของ สต็อกลด ระบบร่างคำขอเติมให้ คลังกลางอนุมัติแล้วจัดรถออกส่งได้เลย</p>
                                    <p>สาขา คลังกลาง คนขับ และผู้บริหาร เห็นข้อมูลชุดเดียวกัน ตั้งแต่ของออกจากคลังจนสาขานับรับ</p>
                                </div>
                            </div>
                            <ol className="ld-cards">
                                {STEPS.map(([Icon, a, b, body]) => (
                                    <li key={a} className="ld-card">
                                        <Icon className="ld-icon" strokeWidth={1.4} aria-hidden="true" />
                                        <h3>{a}<br />{b}</h3>
                                        <p>{body}</p>
                                    </li>
                                ))}
                            </ol>
                        </div>
                        <Link to="/login" className="ld-pill ld-cta">เข้าสู่ระบบ <ArrowRight size={16} /></Link>
                    </div>
                </div>
            </div>
        </main>
    )
}
