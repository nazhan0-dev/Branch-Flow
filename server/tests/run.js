// รันชุดทดสอบ API ทุกไฟล์ทีละไฟล์ (ใช้ฐานข้อมูลเดียวกัน จึงห้ามรันขนานกัน)
//   npm run test:api                ทั้งหมด
//   npm run test:api -- trips       เฉพาะไฟล์ที่ชื่อมีคำว่า trips
const fs = require('fs')
const path = require('path')
const { spawnSync } = require('child_process')

const dir = path.join(__dirname, 'api')
const pick = process.argv[2] || ''
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.test.js') && f.includes(pick)).sort().map((f) => path.join(dir, f))
if (!files.length) {
    console.error(`ไม่พบไฟล์ทดสอบที่ตรงกับ "${pick}"`)
    process.exit(1)
}
const r = spawnSync(process.execPath, ['--test', '--test-concurrency=1', '--test-reporter=spec', ...files], { stdio: 'inherit' })
process.exit(r.status ?? 1)
