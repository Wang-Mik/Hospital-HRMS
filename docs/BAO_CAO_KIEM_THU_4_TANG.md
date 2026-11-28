# Báo Cáo Kiểm Thử 4 Tầng Hệ Thống Hospital HRMS

Tài liệu này tổng hợp thiết kế kiểm thử, kết quả thực nghiệm và nhật ký phát hiện - xử lý lỗi trên 4 phân hệ trọng tâm (Risk-Based & USP-Focused Testing) của hệ thống **Hospital Human Resources Management System with Work Process Tracking**. Toàn bộ bài đo được chạy trực tiếp trên môi trường cục bộ (`Frontend localhost:5173`, `Backend localhost:4000`, `MySQL 8 localhost:3306 / hrm_db`).

---

## 1. Phạm Vi, Kiến Trúc 4 Tầng & Tiêu Chí Nghiệm Thu

### 1.1. Bốn Phân Hệ Trọng Tâm Đưa Vào Kiểm Thử Sâu
Thay vì dàn trải hàng trăm kịch bản CRUD cơ bản, kế hoạch kiểm thử tập trung kiểm chứng sâu 4 phân hệ có rủi ro nghiệp vụ và giá trị độc bản cao nhất:

- **M1 - Tự động xoay kíp 24/7 (`Clinical Roster Optimization Engine` - USP #1)**: Chia kíp đa vai trò, cân bằng tải 30 ngày + hồi phục sinh học 24h, tự động vá lỗ hổng (`AUTO_REBALANCED`), WYSIWYG re-validate và Benchmark Naive vs Optimizer.
- **M2 - Điều động khẩn cấp (`Clinical Surge Command Center` - USP #2)**: 5 cổng an toàn cứng, Khiên chống rút ruột khoa gốc (`Domino Impact Guard`), Bộ lắp ráp kíp đa vai trò (`Team Builder`), Phản hồi 2 chiều tự chuyển tầng (`Zero-Wait Auto-Failover`), Leo thang 1 chạm và SLA Analytics.
- **M3 - Chấm công, Ca trực co giãn & Sổ bàn giao (`Work Process Tracking`)**: Chấm công vào/ra theo ca, ngưỡng vượt trực `<=30p` / `>30p` / `>360p`, chặn người lập tự ký bàn giao và khóa bất biến biên bản `COMPLETED`.
- **M4 - Bảo mật RBAC/IDOR, Nghỉ phép 2 cấp & Lương 2 chiều (`Security & Financial Integrity`)**: Chặn IDOR `403`, ép luồng nghỉ phép `PENDING -> DEPT_APPROVED -> APPROVED` kèm ACID transaction trừ quỹ phép, khóa đợt lương `COMPLETED`/`0` phiếu.

*(Các phân hệ phụ trợ như Danh mục khoa phòng, Công việc hàng ngày, Thông báo, Hồ sơ cơ bản, KPI, Health/Metrics vẫn được bao phủ đầy đủ trong bộ Regression 258 Unit Tests.)*

### 1.2. Kiến Trúc Kiểm Thử 4 Tầng

```mermaid
flowchart TD
    L1["Tầng 1: Unit Test & Coverage\nJest 26 Suites (258 tests) | BVA / EP"]
    L2A["Tầng 2A: Backend Real-DB Integration\nSupertest -> Express -> MySQL hrm_db\nACID TX & Concurrency Race Condition"]
    L2B["Tầng 2B: Frontend UI Interaction\nVitest + React Testing Library\nBanner 2 chiều & Surge Modal"]
    L3["Tầng 3: System Test (E2E)\nChrome Headless thật (CDP)\nMulti-Role SUPER_ADMIN & DOCTOR"]
    L4["Tầng 4: Performance & Stability\nRamp-up 10 -> 50 -> 100 VU (1,280 req)\nPrometheus /metrics Pool Leak Check"]

    L1 --> L2A
    L1 --> L2B
    L2A --> L3
    L2B --> L3
    L3 --> L4
```

### 1.3. Tiêu Chí Bắt Đầu & Nghiệm Thu (Entry / Exit Criteria)
- **Entry Criteria**: Frontend biên dịch 0 lỗi TypeScript (`tsc --noEmit`), Backend kết nối thành công `hrm_db` cục bộ (`GET /health` trả `200 UP`).
- **Exit Criteria**:
  1. Tỷ lệ đạt 100% trên cả Unit Test, Real-DB Integration Test, UI Interaction Test và System Test (E2E).
  2. Không còn lỗi mức độ Critical hoặc High tồn đọng; mọi lỗi thật phát hiện trong lúc chạy test phải được vá và chạy lại xác nhận PASS.
  3. Hiệu năng chịu tải cục bộ đạt `p95 < 500ms`, tỷ lệ lỗi `< 1%`, và `0` kết nối MySQL bị treo (`active_connections = 0`) sau khi dội tải.
  4. Dữ liệu sinh ra trong Integration Test được dọn sạch 100% khỏi `hrm_db`.

---

## 2. Ma Trận Truy Vết Yêu Cầu (Requirements Traceability Matrix - RTM)

| Mã Yêu Cầu | Phân Hệ | Mô Tả Nghiệp Vụ Cốt Lõi | Mã Test Case Ánh Xạ | Kết Quả |
| :--- | :---: | :--- | :--- | :---: |
| **REQ-M1** | M1 | Xoay kíp 2Ca/3Kíp & 3Ca/4Kíp đa vai trò, lọc C1/C3, nghỉ 24h, tự vá ca, WYSIWYG 409, biên 90/91 ngày | `UT-01`, `UT-06`, `IT-01`, `ST-02`, `PT-01A/B` | **PASS** |
| **REQ-M2** | M2 | Điều động khẩn cấp 5 cổng cứng, Khiên khoa gốc, Kíp đa vai trò, tự phản hồi 2 chiều + Auto-Failover, leo thang, chặn race condition | `UT-02`, `IT-02`, `IT-05`, `UI-01`, `UI-02`, `ST-03`, `PT-02A/B` | **PASS** |
| **REQ-M3** | M3 | Chấm công theo ca, biên vượt trực 30/31/360/361p, chống double clock-in, chặn tự ký & khóa bất biến bàn giao `COMPLETED` | `UT-03`, `UT-06`, `IT-03`, `IT-05`, `ST-04`, `PT-03A/B/C` | **PASS** |
| **REQ-M4** | M4 | Chống IDOR 403, tách quyền RBAC đa vai trò, nghỉ phép 2 cấp + TX trừ quỹ phép, khóa đợt lương 0 phiếu / `COMPLETED` | `UT-04`, `UT-06`, `IT-04`, `ST-01`, `ST-05`, `PT-04A/B` | **PASS** |

---

## 3. Tầng 1: Unit Test, Giá Trị Biên (BVA/EP) & Code Coverage

- **Lệnh thực thi**: `npm run test:coverage --workspace=backend`
- **Tổng kết**: **26/26 test suites PASS**, **258/258 test cases PASS** (thời gian chạy 13.30s với coverage; 6.31s chạy thường).

### 3.1. Các Điểm Biên Tiêu Biểu Đã Kiểm Chứng (`backend/tests/boundaryValue.test.js` - `UT-06`)

| Phân hệ | Kỹ thuật | Giá trị đầu vào biên | Kết quả mong đợi & Thực tế | Trạng thái |
| :---: | :---: | :--- | :--- | :---: |
| M1 | BVA | Khoảng ngày xoay kíp `90 ngày` vs `91 ngày` | `90 ngày` -> `200 OK`; `91 ngày` -> `400 Bad Request` | PASS |
| M1 | EP | `start_date > end_date` và tập `0` cán bộ có CCHN `VERIFIED` | Đều bị chặn `400 Bad Request` kèm thông báo rõ ràng | PASS |
| M3 | BVA | Ra ca trễ `30 phút` vs `31 phút` | `30p` -> `AUTO_APPROVED`; `31p` -> `PENDING_APPROVAL` | PASS |
| M3 | BVA | Ra ca trễ `360 phút (6h)` vs `361 phút (>6h)` | `360p` không cảnh báo; `361p` gắn cờ `[CẢNH BÁO BẤT THƯỜNG]` | PASS |
| M4 | BVA | Duyệt đợt lương có `0 phiếu` vs `1 phiếu` | `0 phiếu` -> `400 Bad Request`; `1 phiếu` -> `200 APPROVED` | PASS |

### 3.2. Bảng Đo Độ Phủ Mã Nguồn (Code Coverage - Backend Services Trọng Tâm)

| Tệp Service | Statements (%) | Branches (%) | Functions (%) | Lines (%) |
| :--- | :---: | :---: | :---: | :---: |
| `surgeIntelligenceService.js` (M2 - USP #2) | **89.68%** | 62.96% | **100.00%** | **93.51%** |
| `rosterOptimizerService.js` (M1 - USP #1) | **87.83%** | 75.58% | **94.73%** | **91.98%** |
| `attendanceService.js` (M3) | **87.64%** | 77.20% | **87.50%** | **89.69%** |
| `surgeDispatchService.js` (M2) | 76.55% | 60.22% | 76.66% | 77.51% |
| `payrollService.js` (M4) | 75.31% | 59.05% | 82.14% | 75.39% |
| `leaveService.js` (M4) | 69.44% | 54.22% | **100.00%** | 69.71% |
| `shiftService.js` (M1 & M3) | 66.94% | 54.19% | 73.33% | 67.48% |
| **Toàn bộ dự án Backend (`All files`)** | **63.83%** | **52.80%** | **74.42%** | **64.43%** |

---

## 4. Tầng 2: Integration Test (Real-DB MySQL) & UI Interaction Test (Frontend)

### 4.1. Tầng 2A: Backend Real-DB Integration & Concurrency (`backend/tests/integration/realDb.integration.test.js`)
Chạy trực tiếp trên `http://localhost:4000` kết nối MySQL thật `hrm_db` (`npm run test:integration --workspace=backend`): **5/5 PASS (0.884s)**, dọn sạch 100% bản ghi test sau khi chạy (`CLEANUP_VERIFIED: { handovers: 0, leaves: 0, surges: 0 }`).

| Mã TC | Phân hệ | Luồng tích hợp thực tế trên `hrm_db` | Thời gian | Kết quả |
| :---: | :---: | :--- | :---: | :---: |
| **IT-01** | M1 | Gọi `POST /api/shifts/auto-rotate` (Preview 7 ngày) trên nhân sự + CCHN + nghỉ phép thật của khoa `DEP-HSTC`; kiểm tra `coverage_matrix`, `staff_workload` và Benchmark (`0` vi phạm CCHN). | 58 ms | **PASS** |
| **IT-02** | M2 | Quét ứng viên 5 cổng cứng + Team Builder -> Tạo phiên Surge thật -> Kiểm tra IDOR `403` khi bác sĩ khác gọi `/self-respond` -> Đóng phiên `RESOLVED`. | 56 ms | **PASS** |
| **IT-03** | M3 | Xếp ca thật -> Clock-in -> Chặn bác sĩ khác Clock-out (`403`) -> Chủ ca Clock-out trễ đúng 30p (`AUTO_APPROVED`) -> Lập bàn giao -> Chặn tự ký (`400`) -> Người nhận ký `COMPLETED` (`200`) -> Chặn sửa sau ký (`409`). | 50 ms | **PASS** |
| **IT-04** | M4 | Nộp đơn nghỉ phép -> Chặn HR nhảy cóc `PENDING -> APPROVED` (`400`) -> Trưởng khoa duyệt `DEPT_APPROVED` -> HR xác nhận `APPROVED` (kiểm tra `Leave_Balances.used_days` tăng đúng `+1` trong TX) -> Chặn đổi đơn đã duyệt (`409`) -> Hoàn trả số dư. | 29 ms | **PASS** |
| **IT-05** | M2 & M3 | **Concurrency Race Condition**: Bắn song song `Promise.all` 2 lệnh tạo Surge cùng khoa `DEP-CDHA` và 2 lệnh Clock-in cùng nhân sự `EMP-TECH-001` -> Cả 2 cặp đều trả chính xác `[201, 409]`. | 29 ms | **PASS** |

### 4.2. Nhật Ký Lỗi Thật Phát Hiện & Khắc Phục Nhờ Tầng 2A (Defect Discovery Log)
Việc chạy Integration Test trên MySQL thật (thay vì chỉ dựa vào mock Unit Test) đã bắt sống **2 lỗi production thật**:

1. **DEF-01 (`ER_BAD_FIELD_ERROR` tại `shiftService.js:1775`)**:
   - *Hiện tượng*: `GET /api/shifts/overrun/pending` trả lỗi `500` trên MySQL thật do câu SQL chọn nhầm cột `d.department_name` trong khi bảng `Departments` đặt tên cột là `name`.
   - *Khắc phục*: Sửa thành `d.name AS department_name` và kiểm chứng hết lỗi `500` ở Tầng 3 E2E.
2. **DEF-02 (MySQL InnoDB Gap-Lock Deadlock `ER_LOCK_DEADLOCK` errno 1213 trong `IT-05`)**:
   - *Hiện tượng*: Khi 2 request `POST /api/surge-dispatches` cho cùng khoa bắn đồng thời ở mili-giây giống nhau, cả hai đều chạy `SELECT ... FOR UPDATE` trên tập rỗng rồi cùng `INSERT`, dẫn đến InnoDB Gap-Lock Deadlock làm request thứ 2 văng `500` thay vì `409 Conflict`.
   - *Khắc phục*: Bổ sung cơ chế tuần tự hóa theo khóa khoa/nhân sự (`withDepartmentLock` / `withStaffClockLock`) kết hợp phòng thủ tầng DB ánh xạ `ER_LOCK_DEADLOCK (errno 1213) -> 409 Conflict` ở cả `surgeDispatchService.js` và `attendanceService.js`. Sau khi vá, `IT-05` đạt chuẩn `[201, 409]`.

### 4.3. Tầng 2B: Frontend Component UI Interaction (`frontend/src/components/__tests__/surgeCommand.interaction.test.tsx`)
Chạy bằng **Vitest 2.1 + React Testing Library + jsdom** (`npm test --workspace=frontend`): **2/2 PASS (222ms)**.

| Mã TC | Component | Tương tác giao diện đã kiểm chứng | Kết quả |
| :---: | :--- | :--- | :---: |
| **UI-01** | `ActiveSurgeAlertBanner` | Hiển thị Live SLA Countdown + QĐ 73; chỉ hiện nút phản hồi 2 chiều (`Nhận lệnh 15p`, `Không thể nhận`) khi người đăng nhập khớp `selected_staff_id`, bấm nút gọi đúng `surgeDispatchApi.selfRespond`; ẩn hoàn toàn với tài khoản khác. | **PASS** |
| **UI-02** | `SurgeDispatchModal` | Hiển thị Playbook 1 chạm, huy hiệu `Rủi ro rút ruột khoa gốc` (Domino Guard), chuyển sang tab `Lắp Ráp Kíp Đa Vai Trò` hiển thị đúng ETA tập kết, và chuyển sang tab `Thống Kê SLA & Đối Chứng Benchmark` hiển thị đủ bảng so sánh. | **PASS** |

---

## 5. Tầng 3: System Test (End-to-End Đa Vai Trò Trên Chrome Thật)

Chạy bằng script tự động hóa trình duyệt **Chrome Headless thật qua CDP** (`scripts/system-e2e-chrome.mjs`) trên `http://localhost:5173` + `http://localhost:4000` + `hrm_db`: **5/5 PASS**, **0 lỗi Console JS**, **0 lỗi HTTP 5xx**.

| Mã TC | Phân hệ | Kịch bản E2E thực thi trên Chrome thật | Kết quả thực tế | Trạng thái |
| :---: | :---: | :--- | :--- | :---: |
| **ST-01** | M4 | Mở `/login`, đăng nhập thật tài khoản `admin` (`SUPER_ADMIN`), xác nhận chuyển vào Dashboard. | Chuyển tới `/`, 0 lỗi 5xx, 0 lỗi JS | **PASS** |
| **ST-02** | M1 | Vào `/shifts` -> Mở `+ Tạo Ca` -> Tab `Xoay Kíp` -> Xác nhận ô định biên tối thiểu -> Bấm `Xem Trước Lịch Xoay Kíp` -> Bấm kiểm tra đủ 4 tab Preview Studio (Scorecard, Ma trận, Tải trọng, Benchmark). | Đủ 4 tab, hiển thị rõ bảng `CLINICAL OPTIMIZER` | **PASS** |
| **ST-03** | M2 | Mở Modal `Điều động khẩn cấp` trên `/shifts` -> Xác nhận 4 Clinical Playbooks -> Chuyển tab `Lắp Ráp Kíp Đa Vai Trò` -> Chuyển tab `Thống Kê SLA & Đối Chứng Benchmark`. | Hiển thị đầy đủ Playbooks, Team Builder & Benchmark | **PASS** |
| **ST-04** | M3 & M4 | Điều hướng liên tục qua `/attendance`, `/handovers`, `/leaves`, `/payroll`. | Cả 4 trang tải dữ liệu thật đầy đủ, 0 lỗi 5xx/JS | **PASS** |
| **ST-05** | M4 (Multi-Role) | Đăng xuất, đăng nhập bằng tài khoản bác sĩ thường `dr.c` (`DOCTOR`) -> Xác nhận vào `/shifts` bình thường nhưng gọi `/api/payroll/runs` từ phiên trình duyệt bị chặn `403 Forbidden`. | Đăng nhập `/`, `/api/payroll/runs` trả `403` | **PASS** |

---

## 6. Tầng 4: Performance Test & Kiểm Tra Ổn Định Pool (Cục Bộ)

Chạy bằng script `scripts/performance-test-local.mjs` sử dụng JWT thật, đo 1.280 request theo kịch bản Ramp-up `10 -> 50 -> 100 VU` trên `http://localhost:4000` + `hrm_db`.

### 6.1. Bảng Kết Quả Độ Trễ & Thông Lượng (SLA Target: `p95 < 500ms`, `Error < 1%`)

| Mã TC | Kịch bản & API mục tiêu | VU | Tổng Req | RPS | Avg (ms) | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) | Lỗi (%) | SLA |
| :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **PT-01A** | M1 Auto-Rotate Preview (30 ngày + Benchmark) | 10 | 40 | 289.2 | 31.7 | 24.9 | **62.3** | 63.3 | 65.8 | 0.00% | **PASS** |
| **PT-01B** | M1 Auto-Rotate Preview (90 ngày - Biên tối đa) | 10 | 30 | 78.2 | 110.6 | 123.2 | **139.1** | 142.4 | 147.6 | 0.00% | **PASS** |
| **PT-02A** | M2 Surge Candidates (5 Gates + Domino + Team + Bench) | 10 | 50 | 545.2 | 17.8 | 17.5 | **23.7** | 25.0 | 25.3 | 0.00% | **PASS** |
| **PT-02B** | M2 Surge Candidates (5 Gates + Domino + Team + Bench) | 50 | 150 | 602.7 | 77.2 | 80.3 | **96.0** | 135.9 | 141.4 | 0.00% | **PASS** |
| **PT-03A** | M3 Shifts & Roster Read (Ramp-up) | 10 | 60 | 207.5 | 45.1 | 43.5 | **55.7** | 67.3 | 81.2 | 0.00% | **PASS** |
| **PT-03B** | M3 Shifts & Roster Read (Ramp-up) | 50 | 200 | 210.7 | 207.6 | 225.7 | **243.0** | 347.3 | 351.7 | 0.00% | **PASS** |
| **PT-03C** | M3 Attendance Giờ Giao Ca Cao Điểm | 100 | 300 | 441.5 | 191.0 | 218.5 | **332.5** | 353.7 | 358.8 | 0.00% | **PASS** |
| **PT-04A** | M4 Danh Bạ Nhân Sự (`/api/employees`) | 100 | 300 | 981.6 | 88.6 | 96.6 | **115.5** | 115.9 | 116.5 | 0.00% | **PASS** |
| **PT-04B** | M4 Danh Sách Đợt Lương (`/api/payroll/runs`) | 50 | 150 | 2,552.0 | 18.0 | 19.6 | **22.5** | 25.6 | 26.3 | 0.00% | **PASS** |

### 6.2. Kiểm Tra Ổn Định Tài Nguyên & Rò Rỉ Kết Nối MySQL (`PT-05` qua Prometheus `/metrics`)

| Chỉ số tài nguyên (`/metrics`) | Trước khi dội tải | Sau 1.280 request đồng thời | Đánh giá |
| :--- | :---: | :---: | :--- |
| `hospital_hrm_mysql_pool_connections{state="active"}` | `0` | **`0`** | Không rò rỉ kết nối (0 leak) |
| `hospital_hrm_mysql_pool_connections{state="queued"}` | `0` | **`0`** | Không ùn tắc hàng đợi DB |
| `hospital_hrm_nodejs_heap_size_used_bytes` | `27.5 MB` | `101.2 MB` | Ổn định trong ngưỡng Node.js |

---

## 7. Kết Luận Nghiệm Thu

Hệ thống đã đáp ứng trọn vẹn 100% **Exit Criteria** của Kế hoạch Kiểm thử 4 Tầng v2:
- **Unit Test**: 26/26 suites, 258/258 tests PASS (`rosterOptimizerService` 91.98% line coverage, `surgeIntelligenceService` 93.51% line coverage).
- **Integration & UI Interaction**: 5/5 Real-DB Integration & Concurrency tests PASS (phát hiện và vá dứt điểm 2 lỗi production `DEF-01` & `DEF-02`), 2/2 Frontend Vitest UI Interaction tests PASS.
- **System Test (E2E)**: 5/5 luồng đa vai trò trên Chrome thật PASS, 0 lỗi JS, 0 lỗi HTTP 5xx.
- **Performance & Stability**: 9/9 kịch bản chịu tải đạt chuẩn `p95 < 500ms` (từ `22.5ms` đến `332.5ms` ở mức 100 VU), tỷ lệ lỗi `0.00%`, không rò rỉ kết nối MySQL.
- **Frontend Production Build**: `tsc --noEmit && vite build` đạt 0 lỗi TypeScript (3.12s).
