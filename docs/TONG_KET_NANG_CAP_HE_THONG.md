# Tổng Kết Các Đợt Nâng Cấp Hệ Thống Hospital HRMS

Tài liệu này tóm tắt những nâng cấp cốt lõi đã hoàn thiện trên dự án **Hospital Human Resources Management System with Work Process Tracking** qua 3 đợt liên tiếp. Toàn bộ thay đổi đều chạy trực tiếp trên cơ sở dữ liệu MySQL cục bộ (`hrm_db`, 31 bảng hiện có) mà không cần sửa schema hay chạy lại migration.

---

## Bức Tranh Tổng Quan 3 Đợt Nâng Cấp

```mermaid
flowchart LR
    W1["Đợt 1: Khóa bảo mật & Quy trình lõi\nIDOR 403 | State Machine | ACID TX"]
    W2["Đợt 2 (USP #1): Xoay kíp 24/7\nClinical Roster Optimization Engine"]
    W3["Đợt 3 (USP #2): Điều động khẩn cấp\nClinical Surge Command Center"]
    QA["Kiểm chứng: 25/25 Jest Suites (253 tests)\nFrontend 0 lỗi TS | Draw.io Cloud 32 tab"]

    W1 --> W2 --> W3 --> QA
```

---

## Phần 1: Gia Cố Bảo Mật, Trạng Thái & Giao Dịch (Đợt 1)

Trước đợt sửa này, hệ thống đã có đủ luồng nghiệp vụ cơ bản nhưng còn vài khe hở dễ bị khai thác khi vận hành thật: nhân viên thường có thể gửi request bằng mã của người khác (IDOR), đơn nghỉ phép có thể duyệt nhảy cóc bỏ qua Trưởng khoa, đợt lương đã chốt vẫn sửa được trạng thái, hoặc người lập sổ bàn giao có thể tự ký nhận ca của chính mình.

### 1.1. Những điểm đã khóa lại

| Nhóm xử lý | Vấn đề cũ | Cách đã khắc phục trong code |
| :--- | :--- | :--- |
| **Chống IDOR (403)** | Bác sĩ/điều dưỡng gửi `staff_id` của đồng nghiệp khi chấm công, đổi tài khoản ngân hàng, nộp đơn nghỉ, tải tài liệu hoặc ký bàn giao. | Kiểm tra khớp `req.user.employee_code` tại 5 controller (`attendance`, `payroll`, `employee`, `leave`, `handover`). Riêng chấm công hộ chỉ mở cho `HR_OPERATIONS` và `DEPARTMENT_LEADERS` (Trưởng khoa, Điều dưỡng trưởng). |
| **Sổ bàn giao ca trực** | Người lập sổ có thể tự ký `COMPLETED`, biên bản đã ký vẫn sửa/xóa được. | Chặn `logged_by === acknowledged_by` (`400`) ở cả API lẫn giao diện `ShiftHandovers.tsx`. Biên bản đã `COMPLETED` bị khóa bất biến (`409 Conflict` khi sửa, xóa hoặc ký lại). |
| **Nghỉ phép 2 cấp + TX** | HR có thể nhảy thẳng `PENDING -> APPROVED`, trừ quỹ phép tách rời câu lệnh đổi trạng thái. | Bắt buộc đi đúng 2 bước `PENDING -> DEPT_APPROVED -> APPROVED` (nhảy cóc trả `400`). Đơn đã `APPROVED` hoặc `REJECTED` bị khóa (`409`). Gộp đổi trạng thái và trừ `Leave_Balances` vào chung 1 transaction. |
| **Đợt lương & Ngân hàng + TX** | Đợt lương `COMPLETED` vẫn chuyển ngược được; có thể duyệt đợt 0 phiếu lương; thêm tài khoản chính mới không tắt cờ `is_primary` cũ. | Dùng `SELECT ... FOR UPDATE` trong transaction: khóa cứng `COMPLETED`/`CANCELLED` (`409`), chặn chuyển ngược (`409`), chặn duyệt khi `slip_count === 0` (`400`), đồng bộ `Pay_Slips = PAID` trong cùng transaction. Reset `is_primary = FALSE` cho tài khoản cũ trước khi thêm mới. |

### 1.2. Luồng trạng thái chuẩn sau khi khóa (State Machine)

```mermaid
stateDiagram-v2
    direction LR
    state "Nghỉ phép (Leave_Requests)" as LV {
        [*] --> PENDING
        PENDING --> DEPT_APPROVED: Trưởng khoa duyệt
        PENDING --> REJECTED: Từ chối
        DEPT_APPROVED --> APPROVED: HR xác nhận + TX trừ quỹ phép
        DEPT_APPROVED --> REJECTED: HR từ chối
        APPROVED --> [*]: Khóa 409
        REJECTED --> [*]: Khóa 409
    }

    state "Đợt lương (Payroll_Runs)" as PR {
        [*] --> DRAFT
        DRAFT --> PROCESSING: Nhập bảng lương Kế toán
        DRAFT --> APPROVED: Có >= 1 phiếu lương
        PROCESSING --> APPROVED: Có >= 1 phiếu lương
        APPROVED --> COMPLETED: TX chốt + Pay_Slips PAID
        DRAFT --> CANCELLED
        PROCESSING --> CANCELLED
        APPROVED --> CANCELLED
        COMPLETED --> [*]: Khóa 409
        CANCELLED --> [*]: Khóa 409
    }
```

---

## Phần 2: Tự Động Xoay Kíp 24/7 - Clinical Roster Optimization Engine (Đợt 2 - USP #1)

Bản xoay kíp cũ chỉ gom toàn bộ nhân sự vào một danh sách rồi chia vòng `idx % 3` hoặc `idx % 4`. Cách chia này gặp ba rắc rối lớn ở bệnh viện:
- Một kíp có thể rơi vào 2 Bác sĩ + 0 Điều dưỡng, trong khi kíp kia lại toàn Điều dưỡng.
- Gặp người đang nghỉ phép thì bỏ trống luôn vị trí đó, để lại lỗ hổng trực đêm.
- Không nhìn lại lịch sử 30 ngày nên người vừa trực đêm hôm qua vẫn có thể bị xếp ca sáng hôm nay (chưa đủ 24 giờ hồi phục).

Đợt 2 tách riêng lõi tối ưu sang `backend/src/services/rosterOptimizerService.js` và nâng cấp giao diện xem trước trong `frontend/src/pages/ShiftRostering.tsx` theo 5 trụ cột.

### 2.1. Quy trình xử lý của Engine 5 trụ cột

```mermaid
flowchart TD
    A["Đầu vào: Khoa, 2Ca/3Kíp hoặc 3Ca/4Kíp, Định biên tối thiểu (BS / ĐD / KTV)"] --> B["Gate C1: Lọc CCHN VERIFIED\nLoại cán bộ hết hạn / chưa xác thực"]
    B --> C["Trụ cột 1 & 2: Phân tầng vai trò + Cân bằng tải 30 ngày\nĐẩy người vừa gánh nhiều đêm sang kíp nhẹ hơn"]
    C --> D["Sinh lịch từng ngày & Kiểm tra biên\nGate C3 nghỉ phép | Trùng ca | Nghỉ 24h sau đêm trước start_date"]
    D --> E{"Gặp xung đột\nhoặc thiếu định biên?"}
    E -- "Không" --> F["Ghi nhận ca ROTATION"]
    E -- "Có" --> G["Trụ cột 3: Auto-Backfill\nTìm người cùng vai trò, đủ CCHN & nghỉ >= 24h"]
    G -- "Tìm được" --> H["Gắn nhãn AUTO_REBALANCED"]
    G -- "Hết người" --> I["Đánh dấu UNDERSTAFFED (Lỗ hổng đỏ)"]
    F --> J["Trụ cột 4 & 5: Interactive Preview Studio\n4-KPI Scorecard | Ma trận Ngày x Ca | Bảng tải | Benchmark Naive vs Optimizer"]
    H --> J
    I --> J
    J --> K["Chỉnh tay trực tiếp trên Preview (WYSIWYG)\nLưu chính thức kèm re-validate C1/C3 phía server (409)"]
```

### 2.2. Các điểm nổi bật để trình bày trước Hội đồng
1. **Chia kíp đa vai trò (Multi-Role Crew Composition)**: Trưởng khoa tự nhập định biên tối thiểu (`min_doctors`, `min_nurses`, `min_technicians`). Engine tách riêng từng nhóm chức danh rồi rải theo kiểu snake-draft vào các kíp `TEAM_A..D`, đảm bảo không kíp nào bị khuyết bác sĩ hoặc điều dưỡng.
2. **Công bằng tải trọng 30 ngày & Hồi phục sinh học 24h**: Chỉ dùng 1 câu truy vấn `Shifts` trong khung `[start_date - 30 ngày, end_date + 1 ngày]` để vừa tính số ca đêm/cuối tuần/tổng giờ quá khứ, vừa bắt lỗi sát biên `start_date - 1`, vừa kiểm tra trùng ca.
3. **Tự động vá lỗ hổng (Auto-Backfill Repair)**: Khi một người bị vướng nghỉ phép hoặc thiếu 24h nghỉ, thuật toán không bỏ trống ca mà tự kéo người dự phòng ít tải nhất trong cùng vai trò để bù vào và gắn nhãn `AUTO_REBALANCED`.
4. **Interactive Preview Studio + WYSIWYG Commit**: Ngay trong modal xem trước có 4 chỉ số tổng quan (Độ phủ %, Điểm công bằng 0-100, Số ca vá tự động, Số ca loại C1/thiếu biên), 4 tab trực quan (`Danh sách ca` cho phép đổi người bằng dropdown ngay trên bảng, `Ma trận phủ định biên` tô màu xanh/vàng/đỏ, `Tải trọng & Công bằng`, và `Đối chứng Benchmark`). Khi bấm Lưu, server tái kiểm tra lại toàn bộ `custom_shifts` để đảm bảo không ai lách được Gate C1/C3.
5. **Đối chứng thực nghiệm tích hợp sẵn (Built-in Benchmark)**: Chạy song song thuật toán chia vòng cơ bản (Naive) và Clinical Optimizer trên cùng dữ liệu khoa, hiển thị rõ số vi phạm CCHN, nghỉ phép, trùng ca, thiếu 24h nghỉ đã được triệt tiêu và thời gian tính toán thực tế (`ms`).

---

## Phần 3: Điều Động Khẩn Cấp - Clinical Surge Command Center (Đợt 3 - USP #2)

Ở bệnh viện, lúc 16:50 chiều có thể xảy ra tai nạn giao thông hàng loạt hoặc bác sĩ trực đêm đột ngột báo ốm. Bản điều động cũ đã chấm điểm 4 trụ cột nhưng còn bỏ sót 2 ràng buộc sống còn (chưa chặn người đang nghỉ phép và người đang đứng ca trực hiện tại), độ tin cậy đang gắn cứng `5.0`, và thiếu cơ chế phản hồi hai chiều.

Đợt 3 bổ sung lõi `backend/src/services/surgeIntelligenceService.js`, mở rộng API trong `surgeDispatchService.js` và nâng cấp toàn bộ `SurgeDispatchModal.tsx` cùng `ActiveSurgeAlertBanner.tsx`.

### 3.1. Kiến trúc Trung tâm Chỉ huy & Phản hồi 2 chiều

```mermaid
sequenceDiagram
    actor Coord as Ban GĐ / Trưởng khoa
    participant UI as Surge Modal & Banner
    participant API as SurgeDispatch + Intelligence
    actor Doc as Cán bộ được điều động (#1)

    Coord->>UI: Chọn Playbook (Mức 1 / Mức 2 / Code Red) hoặc Kíp đa vai trò
    UI->>API: GET /api/surge-dispatches/candidates/{dept}
    API->>API: Lọc 5 Cổng cứng (Rest 24h, CCHN, Busy Surge, Leave C3, Active Shift)
    API->>API: Chấm điểm 4 trụ cột + Reliability động - Phạt Khiên khoa gốc (Domino Guard)
    API->>API: Lắp ráp Kíp đa vai trò (Team Builder) & Tính Benchmark Naive vs Engine
    API-->>UI: Trả danh sách ứng viên, Kíp tối ưu, Cảnh báo khoa gốc, Benchmark

    Coord->>API: POST /api/surge-dispatches (Phát lệnh)
    API-->>UI: Bật Banner + Live SLA Countdown + Dự toán QĐ 73

    alt Cán bộ tự phản hồi 2 chiều (Đột phá C)
        Doc->>API: POST /{id}/self-respond (ACCEPTED_15M / 30M hoặc REJECTED)
        API->>API: Kiểm tra đúng chủ lệnh (sai người -> 403)
        API->>API: Nếu REJECTED -> Tự động chuyển tầng #2 ngay (Zero-Wait Auto-Failover)
        API->>API: Nếu ACCEPTED -> Đồng bộ ca EMERGENCY_COVER + Ghi Call Timeline
    else Hết nguồn nội bộ khoa -> Leo thang 1 chạm
        Coord->>API: POST /{id}/escalate (LEVEL_2_DISASTER / CODE_RED)
        API->>API: BGĐ/HR/KHTH -> Mở rộng liên khoa ngay | Trưởng khoa -> Gửi cảnh báo xin duyệt
    end
```

### 3.2. Năm trụ cột & Ba đột phá tạo khác biệt với thị trường

1. **Siết đủ 5 Cổng An Toàn Cứng + Điểm Tin Cậy Động**:
   - Bổ sung **Gate 4 (Nghỉ phép đã duyệt - Gate C3)** và **Gate 5 (Đang trực ca hiện tại - `IN_PROGRESS`/overlap)** bên cạnh 3 cổng cũ (nghỉ 24h sau đêm, CCHN `VERIFIED` còn hạn, không kẹt phiên Surge khác).
   - Thay điểm tin cậy cố định `5.0` bằng **điểm động tính từ lịch sử nhận lệnh trong `Surge_Dispatches`**.
2. **Đột phá A - Khiên Chống Rút Ruột Khoa Gốc (Donor-Department Domino Impact Guard)**:
   - Khi điều động liên khoa (Mức 2 / Code Red), hệ thống tự quét lịch trực 24 giờ tới tại **khoa gốc** của ứng viên.
   - Nếu rút người này sẽ khiến khoa gốc mất bác sĩ/điều dưỡng duy nhất ở ca kế tiếp, hệ thống gắn cờ `CRITICAL_SHORTAGE`, trừ thẳng `12` điểm ưu tiên và hiện cảnh báo đỏ trên giao diện. Nhờ vậy việc cứu Khoa Cấp cứu không vô tình làm vỡ trận Khoa Ngoại hay Khoa Hồi sức sáng hôm sau.
3. **Đột phá B - Bộ Lắp Ráp Kíp Ứng Cứu Đa Vai Trò (Rapid Response Team Builder)**:
   - Cho phép nhập nhu cầu cả kíp (ví dụ: `2 Bác sĩ + 2 Điều dưỡng + 1 KTV`) hoặc chọn nhanh từ **4 Kịch bản chuẩn (Clinical Playbooks)**.
   - Engine ghép ra tổ hợp kíp tối ưu, khống chế không rút quá 50% nhân lực từ cùng một khoa gốc, tính sẵn **Thời gian tập kết đủ kíp (Team Readiness ETA)** và **Tổng dự toán phụ cấp theo QĐ 73/2011/QĐ-TTg**.
4. **Đột phá C - Phản Hồi 2 Chiều & Tự Chuyển Tầng Không Chờ Đợi (Zero-Wait Auto-Failover)**:
   - Trên `ActiveSurgeAlertBanner`, cán bộ đang nhận lệnh thấy trực tiếp 3 nút `Nhận lệnh (15p)`, `Nhận lệnh (30p)`, `Không thể nhận (Chuyển tầng)` gọi `POST /api/surge-dispatches/:id/self-respond` (có khóa IDOR `403`).
   - Ngay khi cán bộ bấm từ chối, hệ thống tự đẩy lệnh sang ứng viên #2 và ghi nhận mốc thời gian vào **Call Cascade Timeline** mà bàn điều phối không cần thao tác tay.
5. **Live SLA Countdown, Leo thang 1 chạm & Thống kê SLA/Benchmark**:
   - Banner chạy đồng hồ đếm ngược từng giây theo ETA (`SLA còn MM:SS` hoặc báo đỏ `QUÁ HẠN SLA +MM:SS`), kèm nút **Leo thang 1 chạm** (cấp Viện kích hoạt liên khoa trực tiếp; Trưởng khoa gửi thông báo đề nghị lên Trực Lãnh đạo viện).
   - Tab **Thống kê SLA & Đối chứng Benchmark** (`GET /api/surge-dispatches/analytics`) tổng hợp tỷ lệ đạt SLA %, thời gian có mặt trung bình, tổng dự toán QĐ 73 và đối chiếu trực tiếp cách gọi thủ công theo danh bạ (Naive Phone-Tree) với Clinical Priority Engine.

---

## Phần 4: Đồng Bộ Tài Liệu & Kết Quả Kiểm Chứng

### 4.1. Sơ đồ Sequence Diagram (Draw.io)
- Đã xóa bản Draw.io dư thừa trên repository (`docs/diagrams/Hospital_HRMS_Sequence_Diagrams.drawio`) để quản lý tập trung một nguồn duy nhất trên Google Drive Cloud (`Hospital_HRMS_Sequence_Diagrams.drawio`).
- Cập nhật đồng bộ 1:1 các tab bị ảnh hưởng qua 3 đợt (`Tab 02, 05, 10, 11, 12, 13, 14, 15, 16, 19, 20, 25, 26`) và bổ sung tab **`Change Log`** (tổng cộng **32 tab**) ghi tóm tắt ngắn gọn từng hạng mục thêm/bớt.

### 4.2. Cổng kiểm tra chất lượng (Quality Gates)
- **Backend Automated Tests (`npm test`)**: **25/25 test suites PASS - 253/253 tests PASS**, bổ sung 3 bộ kiểm thử hồi quy mới:
  - `backend/tests/wave1Guards.test.js` (IDOR 403, State Machine & Transaction).
  - `backend/tests/rosterOptimizer.test.js` (5 trụ cột xoay kíp 24/7, Benchmark & WYSIWYG re-validate).
  - `backend/tests/surgeIntelligence.test.js` (5 cổng cứng, Khiên khoa gốc, Team Builder, Self-Respond Auto-Failover, Escalation & SLA Analytics).
- **Frontend Compilation (`tsc --noEmit && vite build`)**: **0 lỗi TypeScript**, đóng gói sản phẩm sạch sẽ.
- **An toàn Cơ sở dữ liệu & Git**: Giữ nguyên 100% schema `hrm_db` cục bộ trên `localhost:3306`, không kết nối Cloud DB và không thực hiện `git push`.
