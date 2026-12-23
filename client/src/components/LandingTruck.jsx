import './LandingTruck.css'

// รถของหน้าแรก: ตัวรถเป็นรูปเดียว (โลโก้อยู่บนลายตู้ในรูปแล้ว) + ล้อแยกชิ้นให้หมุนได้
// หมุนที่ .dr-rim เท่านั้น แสงเงาบนล้ออยู่กับที่ · blur = ใช้ล้อแบบเบลอตามการหมุน (รถกำลังวิ่งเร็ว)
// เงา เงาสะท้อนบนถนนเปียก และไฟรถ อยู่ในนี้ด้วย ปรับความเข้มผ่านตัวแปร --dusk / --lamp ใน CSS
const WHEELS = [18.589, 26.526, 34.261, 69.064, 91.384] // ตำแหน่ง % ของความกว้างรูป
const MARKERS = [3, 14, 25, 36, 47, 58, 66.5] // ไฟข้างสีอำพันใต้ตู้ (% ของความกว้างรูป)

export default function LandingTruck({ blur }) {
    return (
        <>
            <img className="dr-mirror" src="/landing/truck.webp" alt="" width="2948" height="622" />
            <div className="dr-shadow" />
            <div className="dr-beam" />
            <img className="dr-body" src="/landing/truck.webp" alt="" width="2948" height="622" />
            {WHEELS.map((x) => (
                <i key={x} className="dr-wheel" style={{ left: `${x}%` }}>
                    <img className="dr-rim" src={`/landing/wheel${blur ? '-spin' : ''}.webp`} alt="" width="360" height="360" />
                </i>
            ))}
            <div className="dr-tint" />
            <div className="dr-glow" />
            <img className="dr-edge" src="/landing/truck-rim.webp" alt="" width="1474" height="311" />
            {MARKERS.map((x) => <i key={x} className="dr-marker" style={{ left: `${x}%` }} />)}
            <i className="dr-lamp" />
        </>
    )
}
