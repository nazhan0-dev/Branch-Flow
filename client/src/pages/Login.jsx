import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Eye, EyeOff, Lock, Mail, MapPin, PackageCheck, RefreshCw } from 'lucide-react'
import { errMsg } from '../api/client'
import { HOME, useAuth } from '../store/auth'
import { Button, ErrorBox } from '../components/ui'
import { LogoMark, Wordmark } from '../components/Logo'
import LandingTruck from '../components/LandingTruck'
import './LandingDrive.css'
import './Login.css'

// จุดเด่นของระบบ (แผงซ้าย)
const FEATURES = [
    [RefreshCw, 'เติมสินค้าอัตโนมัติ', 'ของใกล้หมด ระบบร่างคำขอให้สาขาทันที'],
    [MapPin, 'ติดตามรถแบบเรียลไทม์', 'เห็นตำแหน่งรถและเวลาถึงของทุกเที่ยว'],
    [PackageCheck, 'นับและรับของในที่เดียว', 'แจ้งของขาดหรือเสียหายตอนรับได้เลย'],
]

// ช่องกรอกพร้อมไอคอนด้านหน้า (และปุ่มด้านท้ายถ้ามี)
const Field = ({ icon: Icon, label, end, ...rest }) => (
    <label className="block">
        <span className="mb-1.5 block text-sm font-medium">{label}</span>
        <span className="flex h-12 items-center gap-2.5 rounded-xl border border-line bg-white px-3.5 lg-field">
            <Icon size={18} className="shrink-0 text-faint" />
            <input className="h-full min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-faint" {...rest} />
            {end}
        </span>
    </label>
)

// ภาพประกอบ: คลัง (จุดดำ) ส่งของไปหลายสาขา
//  1) เส้นทางวาดออกจากคลัง  2) จุดสาขาเด้งขึ้นทีละจุด  3) รถวิ่งจากคลังไปถึงสาขา ถึงแล้วจุดนั้นกระเพื่อม
//  4) step = ช่องที่กรอกแล้ว: อีเมล → จุดแยกติ๊กถูก, รหัสผ่าน → สาขาติ๊กถูก
const ROUTE_A = 'M40 180C90 180 80 110 150 110S230 50 300 50'
const ROUTE_B = 'M150 110C200 110 220 170 310 170'
const TRIP = 5.2 // วินาทีต่อเที่ยว
const TRIPS = [ // เส้นทางเต็มจากคลัง, เวลาออกรถ (วินาที), สาขาปลายทาง
    [ROUTE_A, 1.6, 300, 50],
    ['M40 180C90 180 80 110 150 110C200 110 220 170 310 170', 1.6 + TRIP / 2, 310, 170],
]
const still = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
// รถมองจากด้านบน หันหัวไปทางขวา
const MiniTruck = () => (
    <>
        <rect x="-14" y="-4.6" width="19" height="9.2" rx="1.2" fill="#fff" />
        <path d="M-14 -1.2H5V1.2H-14Z" fill="#22a45d" />
        <rect x="6" y="-4.4" width="8" height="8.8" rx="2.2" fill="#141614" />
        <path d="M10.6 -3.2Q12.6 -2.6 12.6 0T10.6 3.2Z" fill="#a9e6c3" />
    </>
)
const RouteArt = ({ step }) => (
    <svg viewBox="0 0 360 220" className="w-full" aria-hidden>
        <g fill="none" stroke="#fff" strokeLinecap="round">
            <path className="bl-draw" pathLength="1" d={ROUTE_A} strokeOpacity=".35" strokeWidth="10" style={{ animationDelay: '250ms' }} />
            <path className="bl-draw" pathLength="1" d={ROUTE_B} strokeOpacity=".35" strokeWidth="10" style={{ animationDelay: '700ms' }} />
            <path className="bl-dash" d={ROUTE_A} strokeWidth="3" strokeDasharray="2 12" style={{ '--d': '1200ms' }} />
            <path className="bl-dash" d={ROUTE_B} strokeWidth="3" strokeDasharray="2 12" style={{ '--d': '1400ms' }} />
        </g>
        {/* รถวิ่งตามเส้นทาง (ปิดเมื่อผู้ใช้ตั้งค่าลดการเคลื่อนไหว) */}
        {!still &&
            TRIPS.map(([d, begin, x, y]) => {
                const loop = { dur: `${TRIP}s`, begin: `${begin}s`, repeatCount: 'indefinite' }
                return (
                    <g key={begin}>
                        <circle cx={x} cy={y} r="13" fill="none" stroke="#fff" strokeWidth="3" opacity="0">
                            <animate attributeName="r" values="13;13;30" keyTimes="0;0.8;1" {...loop} />
                            <animate attributeName="opacity" values="0;0;0.8;0" keyTimes="0;0.8;0.82;1" {...loop} />
                        </circle>
                        <g opacity="0">
                            <animate attributeName="opacity" values="0;1;1;0;0" keyTimes="0;0.06;0.78;0.82;1" {...loop} />
                            <animateMotion path={d} rotate="auto" calcMode="spline" keyPoints="0;1;1" keyTimes="0;0.82;1" keySplines="0.45 0 0.3 1;0 0 1 1" {...loop} />
                            <g transform="scale(1.25)"><MiniTruck /></g>
                        </g>
                    </g>
                )
            })}
        <g className="bl-dot-pop" style={{ '--d': '100ms' }}>
            <circle cx="40" cy="180" r="13" fill="#141614" />
            <circle cx="40" cy="180" r="5" fill="#fff" />
        </g>
        {[[150, 110, 650, 1], [300, 50, 1000, 2], [310, 170, 1150, 2]].map(([x, y, d, need]) => (
            <g key={`${x}-${y}`} className="bl-dot-pop" style={{ '--d': `${d}ms` }}>
                <circle cx={x} cy={y} r="13" fill="#fff" />
                <circle cx={x} cy={y} r="5" fill="#22a45d" />
                <g className={`lg-done ${step >= need ? 'is-on' : ''}`}>
                    <circle cx={x} cy={y} r="13" fill="#141614" />
                    <path pathLength="1" d={`M${x - 5} ${y + 0.5}l3.6 3.6l6.6 -7.6`} />
                </g>
            </g>
        ))}
    </svg>
)

// พื้นหลัง: ฉากเย็นชุดเดียวกับหน้าแรก (สไตล์ .dr-* จาก LandingDrive.css) กล้องตั้งนิ่ง มีรถวิ่งผ่านหลังการ์ดเป็นรอบ ๆ
const Backdrop = () => (
    <div className="lg-bg" aria-hidden="true">
        <div className="dr-sky dr-sky-dusk" />
        <div className="dr-sun" />
        <div className="dr-clouds" />
        <div className="dr-layer dr-hills" />
        <div className="dr-haze" />
        <div className="dr-bloom" />
        <div className="dr-layer dr-trees" />
        <div className="dr-road" />
        <div className="dr-layer dr-rail" />
        <div className="dr-layer dr-dash" />
        <div className="lg-truck"><LandingTruck blur /></div>
    </div>
)

export default function Login() {
    const [email, setEmail] = useState('')
    const [password, setPassword] = useState('')
    const [show, setShow] = useState(false)
    const [error, setError] = useState('')
    const [loading, setLoading] = useState(false)
    const [shake, setShake] = useState(0) // นับครั้งที่เข้าสู่ระบบไม่ผ่าน (ใช้เล่นอนิเมชันสั่น)
    const login = useAuth((s) => s.login)
    const navigate = useNavigate()

    const submit = async (e) => {
        e.preventDefault()
        setLoading(true)
        setError('')
        try {
            const user = await login(email.trim(), password)
            navigate(HOME[user.role], { replace: true })
        } catch (err) {
            setError(errMsg(err))
            setShake((n) => n + 1)
        } finally {
            setLoading(false)
        }
    }

    // เส้นทางฝั่งซ้ายเดินตามฟอร์ม: อีเมลถูกรูปแบบ = 1, ใส่รหัสผ่านด้วย = 2 (รหัสผิด = ถอยกลับมา 1)
    const step = /.+@.+\..+/.test(email) ? (password && !error ? 2 : 1) : 0

    // แสงและวงกลมบนแผงเขียวขยับตามเมาส์ (เขียนตัวแปร CSS ตรง ๆ ไม่ต้อง render ใหม่)
    const onMove = (e) => {
        if (still || e.pointerType !== 'mouse') return
        const box = e.currentTarget.getBoundingClientRect()
        e.currentTarget.style.setProperty('--x', ((e.clientX - box.left) / box.width).toFixed(3))
        e.currentTarget.style.setProperty('--y', ((e.clientY - box.top) / box.height).toFixed(3))
    }

    return (
        <div className="relative isolate grid min-h-dvh place-items-center overflow-hidden bg-canvas p-4">
            <Backdrop />
            <Link to="/" className="absolute top-4 left-4 flex items-center gap-1.5 rounded-full px-3 py-2 text-sm text-white transition-colors hover:bg-white hover:text-ink">
                <ArrowLeft size={16} /> หน้าแรก
            </Link>
            <div onPointerMove={onMove} className={`lg-card bl-pop relative grid w-full max-w-[960px] overflow-hidden rounded-[32px] bg-white md:grid-cols-[1.05fr_1fr] ${loading ? 'is-loading' : ''}`}>
                {/* แผงแบรนด์ (ซ่อนบนมือถือ) */}
                <aside className="relative isolate hidden flex-col justify-between overflow-hidden lg-panel bg-brand p-9 text-white md:flex">
                    <span aria-hidden className="lg-spot absolute inset-0" />
                    {/* วงกลมจาง ๆ ตกแต่งพื้นหลัง */}
                    <span aria-hidden className="lg-near bl-float absolute -top-24 -right-24 size-72 rounded-full bg-white/10" />
                    <span aria-hidden className="lg-far bl-float-slow absolute -bottom-32 -left-20 size-80 rounded-full bg-black/10" />

                    <div className="bl-rise relative z-10 flex items-center gap-2.5">
                        <span className="rounded-[14px] bg-white p-1"><LogoMark size={36} /></span>
                        <Wordmark dark className="text-lg [&>span]:text-[#c9f2d9]" />
                    </div>

                    <div className="relative z-10">
                        <RouteArt step={step} />
                        <h2 className="bl-rise mt-4 text-[26px] leading-snug font-semibold" style={{ '--d': '500ms' }}>ส่งของถึงทุกสาขา<br />ตรงเวลา ไม่ขาดสต็อก</h2>
                        <ul className="mt-5 space-y-3.5">
                            {FEATURES.map(([Icon, title, sub], i) => (
                                <li key={title} className="lg-feature bl-rise flex gap-3" style={{ '--d': `${700 + i * 120}ms`, '--i': i }}>
                                    <span className="lg-icon grid size-9 shrink-0 place-items-center rounded-xl bg-white/15"><Icon size={18} /></span>
                                    <span>
                                        <span className="block text-sm font-semibold">{title}</span>
                                        <span className="block text-xs text-white/75">{sub}</span>
                                    </span>
                                </li>
                            ))}
                        </ul>
                    </div>
                </aside>

                {/* ฟอร์ม */}
                {/* key={shake}: รหัสผิด → เล่นสั่นใหม่ทุกครั้ง */}
                <form key={shake} onSubmit={submit} className={`flex flex-col justify-center p-7 sm:p-10 ${shake ? 'bl-shake' : ''}`}>
                    <div className="bl-rise mb-8 flex items-center gap-2.5 md:hidden">
                        <LogoMark size={40} />
                        <Wordmark className="text-lg" />
                    </div>

                    <div className={shake ? '' : 'bl-rise'} style={{ '--d': '150ms' }}>
                        <h1 className="text-[28px] leading-tight font-semibold">เข้าสู่ระบบ</h1>
                        <p className="mt-1 mb-7 text-sm text-muted">ระบบเติมสินค้าและจัดส่งระหว่างสาขา</p>
                    </div>

                    <div className={`flex flex-col gap-4 ${shake ? '' : 'bl-rise'}`} style={{ '--d': '280ms' }}>
                        <Field icon={Mail} label="อีเมล" type="email" autoComplete="username" placeholder="name@company.com" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
                        <Field
                            icon={Lock}
                            label="รหัสผ่าน"
                            type={show ? 'text' : 'password'}
                            autoComplete="current-password"
                            placeholder="••••••••"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            required
                            end={
                                <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'} className="grid size-8 shrink-0 place-items-center rounded-lg text-faint transition-colors hover:bg-soft hover:text-ink">
                                    {show ? <EyeOff key="off" className="lg-swap" size={17} /> : <Eye key="on" className="lg-swap" size={17} />}
                                </button>
                            }
                        />
                    </div>

                    <div className="mt-5"><ErrorBox>{error}</ErrorBox></div>
                    <Button type="submit" size="lg" disabled={loading} className={`lg-go mt-2 w-full ${shake ? '' : 'bl-rise'}`} style={{ '--d': '400ms' }}>
                        {loading ? (
                            <>
                                <svg className="lg-go-truck" viewBox="-16 -6 32 12" width="44" aria-hidden="true"><MiniTruck /></svg>
                                กำลังเข้าสู่ระบบ…
                            </>
                        ) : (
                            <>เข้าสู่ระบบ <ArrowRight size={18} aria-hidden="true" /></>
                        )}
                    </Button>

                    <p className={`mt-6 text-center text-xs text-muted ${shake ? '' : 'bl-rise'}`} style={{ '--d': '480ms' }}>ยังไม่มีบัญชีหรือลืมรหัสผ่าน · ติดต่อฝ่ายคลังกลาง</p>
                </form>
            </div>
        </div>
    )
}
