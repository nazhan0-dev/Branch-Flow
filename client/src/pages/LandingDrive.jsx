import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, ChartColumn, Store, Truck, Warehouse } from 'lucide-react'
import LandingTruck from '../components/LandingTruck'
import { LogoMark, Wordmark } from '../components/Logo'
import { HUB, MAP_VIEW, ROUTES } from '../lib/thailandMap'
import './LandingDrive.css'

/* =====================================================================
   หน้าจอแรก: รถออกวิ่งส่งของยามเย็น
   - เปิดหน้า = รถวิ่งเข้าฉาก ฟ้าเปลี่ยนจากบ่ายเป็นเย็น แผนที่กับเส้นทางค่อย ๆ ขึ้นเอง
   - รถวิ่งต่อเรื่อย ๆ เลื่อนลง = รถเร่งออกไปทางขวา แล้วไปโผล่ในฉากขั้นตอนการทำงาน
   ===================================================================== */

// ป้ายสาขาบนแผนที่ · h = ความสูงเสา · side = ไม่มีเสา ป้ายอยู่ขวาของจุด
const STOPS = [
    { name: 'เชียงใหม่', road: ROUTES.north, h: 34 },
    { name: 'ขอนแก่น', road: ROUTES.isan, h: 34 },
    { name: 'บางแสน', road: ROUTES.east, h: 0, side: true },
    { name: 'หาดใหญ่', road: ROUTES.south, h: 34 },
].map((s) => ({ ...s, at: s.road.split('L').pop().split(' ') }))

// เสาแสงปักบนแผนที่ มีป้ายชื่ออยู่บนยอด
const Pin = ({ h, side, children }) => (
    <>
        {!side && <path className="dr-stem" d={`M0 0V${-h}`} />}
        {!side && <circle className="dr-tip" cy={-h} r="1.9" />}
        <text x={side ? 8 : 0} y={side ? 5 : -h - 8} textAnchor={side ? 'start' : 'middle'}>{children}</text>
    </>
)
const ROLES = [[Store, 'สาขา'], [Warehouse, 'คลังกลาง'], [Truck, 'คนขับ'], [ChartColumn, 'ผู้บริหาร']]

const WHEEL_R = 0.0278 // รัศมีล้อรวมยาง เทียบความกว้างรถ

const CRUISE = 0.36 // ความเร็ววิ่งปกติ (ความกว้างรถต่อวินาที)
const INTRO = 4.6 // ความยาวฉากเปิด (วินาที)
const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v))
const span = (v, a, b) => clamp((v - a) / (b - a)) // ช่วง a→b ของฉากเปิด แปลงเป็น 0→1
const easeOut = (v) => 1 - (1 - v) ** 3
const easeInOut = (v) => (v < 0.5 ? 4 * v ** 3 : 1 - (-2 * v + 2) ** 3 / 2)

const Line = ({ children }) => <span className="ld-line"><span>{children}</span></span>

export default function LandingDrive({ onSteps }) {
    const root = useRef(null)

    useEffect(() => {
        const el = root.current
        const $ = (q) => el.querySelector(q)
        const $$ = (q) => [...el.querySelectorAll(q)]
        const stage = $('.dr-stage')
        const truck = $('.dr-truck')
        const wheels = $$('.dr-rim')
        const layers = $$('[data-speed]').map((n) => ({ n, speed: Number(n.dataset.speed), tile: 1 }))
        const lines = $$('.dr-title .ld-line > span')
        const map = $('.dr-map')
        const routes = $$('.dr-route').map((path, i) => ({
            path,
            len: path.getTotalLength(),
            trail: $(`.dr-trail[data-i="${i}"]`),
            spark: $(`.dr-spark[data-i="${i}"]`),
            stop: $(`.dr-stop[data-i="${i}"]`),
        }))
        const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches

        let vw, vh, tw
        const layout = () => {
            vw = stage.clientWidth
            vh = stage.clientHeight
            tw = truck.offsetWidth
            layers.forEach((l) => { l.tile = parseFloat(getComputedStyle(l.n).getPropertyValue('--tile')) || 1 })
        }
        layout()

        // ---------- เมาส์: ฉากขยับตามนิดเดียวให้มีมิติ ----------
        let mx = 0
        let my = 0
        let tx = 0
        let ty = 0
        const onMove = (e) => {
            if (still || e.pointerType !== 'mouse') return
            tx = e.clientX / vw - 0.5
            ty = e.clientY / vh - 0.5
        }
        stage.addEventListener('pointermove', onMove)

        // ---------- วนเฟรม (เฉพาะตอนฉากอยู่ในจอ) ----------
        let id = 0
        let last = 0
        let lastE = 0
        let played = 0 // วินาทีที่ฉากเปิดเล่นไปแล้ว
        let dist = 0 // ระยะที่รถวิ่งไปแล้ว (px)
        let boost = 0
        const tick = (now) => {
            id = requestAnimationFrame(tick)
            const dt = clamp((now - last) / 1000, 0.001, 0.05)
            last = now
            const box = el.getBoundingClientRect()
            played += dt
            const d = clamp(played / INTRO)
            const e = clamp(-box.top / (box.height - vh)) // เลื่อนออกจากฉาก

            // รถวิ่งเข้าฉาก แล้ววิ่งต่อเรื่อย ๆ เร็วขึ้นตามแรงเลื่อน
            const enter = still ? 1 : easeOut(span(d, 0, 0.42))
            boost += (Math.min(2.5, (Math.abs(e - lastE) / dt) * 1.4) - boost) * (1 - Math.exp(-dt * 5))
            lastE = e
            if (!still) dist += tw * CRUISE * (1 + boost) * dt
            const leave = still ? 0 : e * e * (vw * 1.1 - truck.offsetLeft)
            const x = leave - (1 - enter) * tw * 1.05
            const bob = still ? 0 : Math.sin(now / 130) * 0.6 + Math.sin(now / 47) * 0.35
            truck.style.transform = `translate3d(${x - mx * 14}px,${bob}px,0)`
            const deg = ((((dist + x) / (tw * WHEEL_R)) * 180) / Math.PI) % 360
            wheels.forEach((w) => { w.style.transform = `rotate(${deg}deg)` })
            layers.forEach((l) => { l.n.style.transform = `translate3d(${-((dist * l.speed) % l.tile)}px,0,0)` })

            mx += (tx - mx) * (1 - Math.exp(-dt * 4))
            my += (ty - my) * (1 - Math.exp(-dt * 4))
            stage.style.setProperty('--mx', mx.toFixed(4))
            stage.style.setProperty('--my', my.toFixed(4))
            stage.style.setProperty('--dusk', (still ? 1 : easeInOut(span(d, 0.08, 0.85))).toFixed(4))

            stage.style.setProperty('--night', e.toFixed(3))

            // หัวข้อขึ้นทีละบรรทัด
            lines.forEach((l, i) => {
                const p = still ? 1 : easeOut(span(d, 0.1 + i * 0.06, 0.28 + i * 0.06))
                l.style.transform = `translateY(${(1 - p) * 125}%)`
            })
            // แผนที่: แผ่ออกจากคลังกลาง → เส้นทางลากไปแต่ละสาขา → แสงไฟรถวิ่งส่งของ
            map.style.setProperty('--open', (still ? 1 : easeInOut(span(d, 0.24, 0.6))).toFixed(3))
            routes.forEach((r, i) => {
                const p = still ? 1 : easeInOut(span(d, 0.42 + i * 0.06, 0.62 + i * 0.06))
                r.path.style.strokeDashoffset = 1 - p
                r.stop.classList.toggle('is-on', p > 0.98)
                // แสงไฟรถวิ่งจากคลังไปถึงสาขา ทิ้งหางไว้ข้างหลัง
                const go = still ? 0.6 : (now / 1000 / (2.4 + r.len / 42) + i * 0.31) % 1
                const f = easeInOut(go)
                const at = r.path.getPointAtLength(r.len * f)
                const on = p < 1 ? 0 : Math.min(1, go * 7, (1 - go) * 7)
                r.spark.setAttribute('transform', `translate(${at.x} ${at.y})`)
                r.spark.style.opacity = on
                r.trail.style.strokeDashoffset = 0.3 - f
                r.trail.style.opacity = on
            })
            stage.classList.toggle('is-side', still || d > 0.3)
            stage.classList.toggle('is-foot', still || d > 0.4)
        }
        const io = new IntersectionObserver(([e]) => {
            cancelAnimationFrame(id)
            if (!e.isIntersecting) return
            last = performance.now()
            id = requestAnimationFrame(tick)
        })
        io.observe(el)
        const ro = new ResizeObserver(layout)
        ro.observe(stage)
        ro.observe(truck)

        return () => {
            cancelAnimationFrame(id)
            io.disconnect()
            ro.disconnect()
            stage.removeEventListener('pointermove', onMove)
        }
    }, [])

    return (
        <section ref={root} className="dr" aria-label="เส้นทางจัดส่งถึงทุกสาขา">
            <div className="dr-stage">
                {/* ฉากหลัง */}
                <div className="dr-scene" aria-hidden="true">
                    <div className="dr-sky" />
                    <div className="dr-sky dr-sky-dusk" />
                    <div className="dr-sun" />
                    <div className="dr-clouds" />
                    <div className="dr-layer dr-hills" data-speed="0.03" />
                    <div className="dr-haze" />
                    <div className="dr-bloom" />
                    <div className="dr-layer dr-trees" data-speed="0.22" />
                    <div className="dr-road" />
                    <div className="dr-night" />
                    <div className="dr-layer dr-rail" data-speed="0.8" />
                    <div className="dr-layer dr-dash" data-speed="1" />
                </div>

                {/* รถ: ตัวถัง ล้อ แสง และเงาสะท้อนอยู่ใน LandingTruck */}
                <div className="dr-truck" aria-hidden="true">
                    <LandingTruck blur />
                </div>
                <div className="dr-shade" aria-hidden="true" />

                <header className="ld-nav dr-nav">
                    <span className="ld-logo"><LogoMark size={36} /><Wordmark dark /></span>
                    <nav className="ld-links">
                        <button type="button" className="ld-link" onClick={onSteps}>ขั้นตอนการทำงาน</button>
                        <Link to="/login" className="ld-pill">เข้าสู่ระบบ</Link>
                    </nav>
                </header>

                <h1 className="dr-title">
                    <Line>ไกลแค่ไหน</Line>
                    <Line>ของก็ถึง</Line>
                    <Line>ทุกสาขา</Line>
                </h1>

                <div className="dr-side">
                    <p className="dr-tag"><span>เห็นทุกเที่ยว</span><span>ตั้งแต่ออกคลัง</span><span>จนถึงหน้าร้าน</span></p>
                    <p className="dr-note">คนขับแชร์ตำแหน่งสดตลอดทาง สาขารู้ล่วงหน้าว่าของจะถึงเมื่อไร</p>
                </div>

                {/* แผนที่: ภาพภูมิประเทศอยู่นิ่ง เส้นทางกับป้ายเป็น SVG ซ้อนข้างบน ใช้พิกัดเดียวกัน */}
                <div className="dr-map" role="img" aria-label="แผนที่เส้นทางจากคลังกลางไปเชียงใหม่ ขอนแก่น บางแสน และหาดใหญ่">
                    <img src="/landing/thailand.webp" alt="" width={MAP_VIEW[2] * 3} height={MAP_VIEW[3] * 3} />
                    <svg viewBox={MAP_VIEW.join(' ')} aria-hidden="true">
                        <defs>
                            <radialGradient id="dr-flare">
                                <stop offset="0" stopColor="#fff" /><stop offset="0.16" stopColor="#fff3d0" /><stop offset="0.4" stopColor="#ffc56e" stopOpacity="0.45" /><stop offset="1" stopColor="#ff9d3c" stopOpacity="0" />
                            </radialGradient>
                        </defs>
                        {STOPS.map((s) => <path key={s.name} className="dr-road-glow" d={s.road} />)}
                        {STOPS.map((s) => <path key={s.name} className="dr-route" pathLength="1" d={s.road} />)}
                        {STOPS.map((s, i) => <path key={s.name} className="dr-trail" data-i={i} pathLength="1" d={s.road} />)}
                        {STOPS.map((s, i) => <circle key={s.name} className="dr-spark" data-i={i} r="9" fill="url(#dr-flare)" />)}
                        {STOPS.map((s, i) => (
                            <g key={s.name} className="dr-stop" data-i={i} transform={`translate(${s.at})`}>
                                <ellipse className="dr-ping" rx="6" ry="4.2" style={{ '--d': `${i * 450}ms` }} />
                                <ellipse className="dr-foot-dot" rx="3" ry="2.1" />
                                <Pin h={s.h} side={s.side}>{s.name}</Pin>
                            </g>
                        ))}
                        <g className="dr-hub" transform={`translate(${HUB})`}>
                            <ellipse className="dr-ping" rx="9" ry="6.3" />
                            <ellipse className="dr-foot-dot" rx="4.4" ry="3.1" />
                            <Pin h={52}>คลังกลาง</Pin>
                        </g>
                    </svg>
                </div>

                <div className="dr-foot">
                    <div className="dr-roles">
                        <strong>4</strong>
                        <p>บทบาท ใช้ข้อมูล<br />ชุดเดียวกัน</p>
                        <ul>
                            {ROLES.map(([Icon, name], i) => (
                                <li key={name} title={name} style={{ '--i': i }}><Icon size={18} aria-hidden="true" /><span>{name}</span></li>
                            ))}
                        </ul>
                    </div>
                    <Link to="/login" className="dr-cta">
                        <span>เข้าสู่ระบบ</span>
                        <i aria-hidden="true"><ArrowUpRight size={22} /></i>
                    </Link>
                </div>
            </div>
        </section>
    )
}
