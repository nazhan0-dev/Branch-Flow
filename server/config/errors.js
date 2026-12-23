// error ที่ตั้งใจส่งกลับให้ผู้ใช้ (เช่น ข้อมูลไม่ถูกต้อง, ไม่มีสิทธิ์)
class HttpError extends Error {
    constructor(status, message, details) {
        super(message)
        this.status = status
        this.details = details
    }
}

const fail = (status, message, details) => {
    throw new HttpError(status, message, details)
}

// ห่อ handler แบบ async ให้ error ไปถึง error middleware
const handle = (fn) => async (req, res, next) => {
    try {
        await fn(req, res, next)
    } catch (err) {
        next(err)
    }
}

// แปลงค่าเป็นจำนวนเต็มบวก ไม่ผ่าน = 400
// max: กันตัวเลขใหญ่เกินคอลัมน์ INT ในฐานข้อมูล (ไม่อย่างนั้น MySQL จะ error เป็น 500)
const MAX_INT = 1_000_000
const posInt = (value, field, { allowZero = false, max = MAX_INT } = {}) => {
    // รับเฉพาะตัวเลขหรือข้อความตัวเลข: null, '' และ [] แปลงเป็น 0 ได้ ถ้าปล่อยผ่านจะกลายเป็น "นับได้ 0"
    const n = typeof value === 'number' || (typeof value === 'string' && value.trim()) ? Number(value) : NaN
    if (!Number.isInteger(n) || n < 0 || (!allowZero && n === 0)) {
        fail(400, `${field} ต้องเป็นจำนวนเต็ม${allowZero ? 'ที่ไม่ติดลบ' : 'บวก'}`)
    }
    if (n > max) fail(400, `${field} ต้องไม่เกิน ${max.toLocaleString('en-US')}`)
    return n
}

// id จาก URL / query: ไม่ใช่ตัวเลข = 400 (ไม่จำกัด 1,000,000 เพราะ id เพิ่มขึ้นเรื่อย ๆ)
const idOf = (value, field = 'id') => posInt(value, field, { max: Number.MAX_SAFE_INTEGER })

module.exports = { HttpError, fail, handle, posInt, idOf }
