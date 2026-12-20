# KỊCH BẢN THUYẾT MINH DEMO TRỰC TUYẾN — HỆ THỐNG QUẢN TRỊ NHÂN SỰ Y TẾ (HOSPITAL HRMS)

**Thời lượng video gốc:** 14 phút 24 giây (`Demo_full.mp4`, độ phân giải 1920x1080)  
**Môi trường chạy thực tế:** `https://hospital-hrms.vercel.app` kết nối cơ sở dữ liệu đám mây TiDB Cloud (tương thích MySQL)  
**Mục đích sử dụng:** Đọc trực tiếp qua mic khi trình chiếu video qua cuộc gọi trực tuyến. Vì video thao tác khá nhanh, mỗi phần đều gắn mốc `[BẤM DỪNG TẠI MM:SS]` để bạn chủ động dừng hình, trình bày trọn vẹn ý nghĩa nghiệp vụ rồi mới bấm phát tiếp.

---

## HƯỚNG DẪN NHANH KHI THUYẾT TRÌNH QUA CALL

1. **Cách điều khiển nhịp dừng video:** Trước các màn hình có nhiều thao tác nối tiếp (như Tự động xoay kíp, Điều động khẩn cấp hay Chấm điểm KPI), hãy bấm dừng tại giây gợi ý để giới thiệu bức tranh tổng thể trước, rồi bấm phát cho chuột chạy hết lượt thao tác.
2. **Cách đọc tự nhiên qua mic:** Toàn bộ phần `Lời đọc` đã được chuyển sang tiếng Việt trôi chảy, ngắt câu rõ ràng và hạn chế tối đa các cụm từ kỹ thuật khó nghe qua đường truyền thoại. Các chữ tiếng Anh nằm trong phần `Thao tác trên màn hình` chỉ giúp bạn liếc mắt đối chiếu đúng vị trí nút bấm.
3. **Bốn tài khoản xuất hiện xuyên suốt trong video:**
   - `hr.k` - **Nguyễn Văn K** (`EMP-HR-001`): Trưởng phòng Tổ chức Cán bộ (quản trị hồ sơ, hợp đồng, chứng chỉ, xếp ca, khen thưởng).
   - `dr.b` - **Bác sĩ Chuyên khoa Nguyễn Văn B** (`EMP-DOC-001`): Trưởng khoa Hồi sức Tích cực & Chống độc (duyệt ca, duyệt nghỉ phép cấp khoa, ký bàn giao, giao việc, đánh giá KPI, xem lương).
   - `director` - **Giám đốc Nguyễn Thành Long** (`EMP-DIR-001`): Ban Giám đốc Bệnh viện (điều động khẩn cấp liên khoa mức độ cao).
   - `rn.f` - **Điều dưỡng Nguyễn Văn F** (`EMP-NUR-001`): Nhân viên lâm sàng (nhận việc hằng ngày, gửi đơn xin nghỉ phép, tra cứu danh bạ).

---

## LỜI MỞ ĐẦU (ĐỌC TRƯỚC KHI BẤM PHÁT VIDEO — KHOẢNG 20 GIÂY)

**Trạng thái:** Giữ video đứng yên tại `00:00` (màn hình Đăng nhập).

> **Lời đọc:**
> "Kính chào quý thầy cô và hội đồng. Hôm nay em xin phép trình bày phần demo hệ thống Quản trị Nhân sự Bệnh viện và Theo dõi Quy trình Làm việc Lâm sàng đang được triển khai chạy trực tuyến thực tế trên mạng. Hệ thống được xây dựng bám sát quy chế bệnh viện với bốn vai trò sử dụng chính, từ Phòng Nhân sự, Ban Giám đốc, Trưởng khoa cho đến bác sĩ và điều dưỡng trực tiếp đứng ca. Em xin phép đi tuần tự từng quy trình từ khâu quản lý hồ sơ, xếp lịch trực, điều động ứng phó khẩn cấp, chấm công bàn giao cho đến tính lương và hạ tầng máy chủ phía dưới."

---

## PHẦN 1: ĐĂNG NHẬP, CHUYỂN NGỮ VÀ TỔNG QUAN PHÒNG NHÂN SỰ (`00:00 - 00:06`)

- **Điều khiển video:** Bấm phát từ `00:00` đến `00:05`, sau đó **`[BẤM DỪNG TẠI 00:05]`** trước khi chuột mở sang Hồ sơ cá nhân.
- **Thao tác trên màn hình:** Tài khoản `hr.k` (`Nguyễn Văn K`) chuyển ngôn ngữ Việt sang Anh tại `/login`, nhấn Đăng nhập vào Trang chủ Phòng Nhân sự.

> **Lời đọc:**
> "Đầu tiên, em đăng nhập vào hệ thống bằng tài khoản của Trưởng phòng Nhân sự Nguyễn Văn K. Ngay tại màn hình đăng nhập, người dùng có thể chuyển đổi trực tiếp giữa tiếng Việt và tiếng Anh; trong video demo này giao diện được chuyển sang tiếng Anh để dễ theo dõi theo chuẩn quốc tế."
>
> *(Bấm dừng tại `00:05`)*  
> "Khi bước vào trang chủ, Phòng Nhân sự sẽ thấy ngay bảng tổng hợp các việc cần xử lý gấp: bên trái là danh sách đơn xin nghỉ phép đang chờ duyệt và một khung cảnh báo viền đỏ báo hiệu có chứng chỉ hành nghề sắp hết hạn. Bên phải là thông báo nội bộ về việc dữ liệu chấm công tháng 12 đã sẵn sàng tổng hợp lương, đi kèm các lối tắt vào nhanh phần quản lý hợp đồng, chứng chỉ, bảng lương và điều động khẩn cấp. Tiếp theo, em mở mục Hồ sơ cá nhân ở góc phải trên cùng."

---

## PHẦN 2: HỒ SƠ CÁN BỘ Y TẾ VÀ NĂNG LỰC CÁ NHÂN (`00:07 - 00:25`)

- **Điều khiển video:** Bấm phát từ `00:06` đến `00:25`. Có thể **`[BẤM DỪNG TẠI 00:18]`** hoặc **`[00:23]`** nếu muốn nói kỹ hơn về từng mục con.
- **Thao tác trên màn hình:** Vào `/profile` -> xem lý lịch & thêm người liên hệ khẩn cấp -> qua tab Điểm KPI & Khen thưởng -> xem Hợp đồng lao động -> xem Bảo hiểm xã hội & Y tế.

> **Lời đọc:**
> "Trong hồ sơ cá nhân của mỗi cán bộ y tế, hệ thống chia làm bảy mục thông tin liền mạch từ lý lịch cá nhân, bằng cấp chuyên môn, chứng chỉ hành nghề cho đến hợp đồng và bảo hiểm. Ở mục đầu tiên, nhân sự có thể tự cập nhật thông tin người thân liên hệ khi có tình huống khẩn cấp như thao tác em đang thêm mới trên màn hình."
>
> *(Tại `00:18` — tab Đánh giá KPI & Khen thưởng)*  
> "Sang mục đánh giá hiệu suất hằng tháng, mỗi nhân sự theo dõi được chi tiết điểm từng tháng, như tháng 11 và tháng 12 đạt loại A trên 95 điểm, hay tháng 10 đạt 75,5 điểm loại C, kèm sáu nhóm tiêu chí thành phần và các quyết định khen thưởng đã được cấp."
>
> *(Tại `00:21 - 00:23` — Hợp đồng & Bảo hiểm)*  
> "Ở hai mục kế tiếp là lịch sử hợp đồng lao động, quá trình nâng bậc lương và đầy đủ mã số sổ bảo hiểm xã hội, thẻ bảo hiểm y tế cùng mức lương đóng bảo hiểm 22 triệu 400 nghìn đồng để cán bộ y tế tự đối chiếu minh bạch quyền lợi của mình."

---

## PHẦN 3: BÀN LÀM VIỆC LÂM SÀNG CỦA TRƯỞNG KHOA (`00:26 - 00:46`)

- **Điều khiển video:** Bấm phát từ `00:26` đến `00:42`, **`[BẤM DỪNG TẠI 00:42]`** để giới thiệu bảng theo dõi các ca đang trực cuối trang.
- **Thao tác trên màn hình:** Đăng nhập tài khoản `dr.b` (`Bác sĩ Nguyễn Văn B` - Trưởng khoa Hồi sức Tích cực & Chống độc), xem các việc chờ Trưởng khoa duyệt và cuộn xuống cuối trang chủ.

> **Lời đọc:**
> "Bây giờ em chuyển sang góc nhìn của khối lâm sàng, cụ thể là tài khoản Bác sĩ Nguyễn Văn B, Trưởng khoa Hồi sức Tích cực và Chống độc. Ngay khi đăng nhập, giao diện trang chủ đã tự điều chỉnh đúng theo vai trò: ở dải đầu trang có sẵn nút Vào ca nhanh để bác sĩ bấm giờ ngay khi đến khoa."
>
> "Bên dưới là danh sách 22 đầu việc đang chờ Trưởng khoa xử lý, gồm bốn đơn xin nghỉ phép của nhân viên trong khoa cần duyệt bước một và hai biên bản bàn giao ca trực đang chờ ký xác nhận. Ở góc phải bên dưới, hệ thống còn nhắc lịch số ngày phép năm còn lại là 9,5 ngày để cán bộ chủ động sắp xếp nghỉ ngơi."
>
> *(Bấm dừng tại `00:42`)*  
> "Khi cuộn xuống cuối trang, Trưởng khoa và Ban Giám đốc quan sát được danh sách tất cả nhân sự đang đứng ca ở từng khoa phòng ngay tại thời điểm hiện tại, bao gồm cả nhân sự đang được điều động tăng cường gắn nhãn màu đỏ như trường hợp điều dưỡng Lê Văn Khang."

---

## PHẦN 4: PHÂN HỆ QUẢN TRỊ NHÂN SỰ TỔNG THỂ (`00:47 - 01:57`)

- **Điều khiển video:** Bấm phát từ `00:48` đến `01:56`. Nên **`[BẤM DỪNG NHANH TẠI 01:02]`**, **`[01:18]`** và **`[01:36]`** vì chuột chuyển giữa các mục rất nhanh.
- **Thao tác trên màn hình:** Tài khoản `hr.k` mở `HR Management` (`/hr`) -> Tab Hợp đồng (`+ Add Contract`) -> Tab Bảo hiểm (`Update`) -> Tab Giám sát Chứng chỉ -> Tab Khen thưởng & Kỷ luật (`+ Issue Decision` tạo `QĐ-KT-2026/811`).

> **Lời đọc:**
> "Quay lại tài khoản Phòng Nhân sự, em mở phân hệ Quản trị Nhân sự tổng thể đang quản lý 41 hồ sơ cán bộ của toàn bệnh viện."
>
> *(Tại `00:50 - 01:12` — Hợp đồng & Bảo hiểm)*  
> "Ở phần Hợp đồng lao động, bộ lọc cho phép tách riêng những hợp đồng sắp hết hạn trong vòng 30 hoặc 60 ngày để bộ phận nhân sự kịp thời gia hạn. Em mở thử hộp thoại tạo một hợp đồng mới mức lương 18 triệu đồng với đầy đủ thông tin chức danh và thời hạn. Chuyển sang mục Bảo hiểm ngay bên cạnh, Phòng Nhân sự cập nhật tập trung đủ bốn loại bảo hiểm bắt buộc cho từng bác sĩ và điều dưỡng, trong đó có bảo hiểm tai nạn lao động và bệnh nghề nghiệp đặc thù của ngành y."
>
> *(Tại `01:16 - 01:22` — Giám sát Chứng chỉ)*  
> "Một mảng kiểm soát tuân thủ rất quan trọng ở bệnh viện là Chứng chỉ hành nghề. Hệ thống theo dõi toàn bộ 38 chứng chỉ, tự động dựng ô cảnh báo đỏ nếu có chứng chỉ sắp hết hạn dưới 30 ngày, chẳng hạn như trường hợp còn 27 ngày được tô vàng rõ ràng ngay trên bảng."
>
> *(Tại `01:24 - 01:56` — Khen thưởng & Kỷ luật)*  
> "Kế tiếp là phần Khen thưởng và Kỷ luật. Nhân sự có thể lọc riêng từng nhóm quyết định và ban hành quyết định mới trực tiếp. Như trên màn hình, em nhập một quyết định khen thưởng thành tích cấp cứu xuất sắc với mức thưởng 2 triệu đồng; ngay khi bấm lưu, hệ thống xác nhận thành công và cập nhật vào danh sách."

---

## PHẦN 5: LỊCH CÔNG TÁC, QUẢN LÝ CA TRỰC VÀ DUYỆT QUÁ GIỜ (`01:58 - 02:55`)

- **Điều khiển video:** Bấm phát từ `01:58` đến `02:55`. **`[BẤM DỪNG TẠI 02:18]`** (khi mở chi tiết ca trực và báo quá giờ) và **`[BẤM DỪNG TẠI 02:42]`** (khi duyệt phụ cấp quá giờ).
- **Thao tác trên màn hình:** Tài khoản `dr.b` vào Lịch làm việc & Trực (`/shifts`) -> xem nút chỉ định Thư ký khoa -> mở chi tiết Ca 2 chiều ngày 17/12 -> xem đồng nghiệp trực chung & mục báo quá giờ -> qua chế độ Tháng & Danh sách -> bấm thanh cảnh báo vàng duyệt 2 ca quá giờ (`Lê Thanh Hương` +35 phút, `Trịnh Minh Quân` +45 phút).

> **Lời đọc:**
> "Tiếp theo là phân hệ Lịch làm việc và Trực 24 trên 7. Giao diện được thiết kế theo bố cục quen thuộc giống Lịch của Google để bác sĩ và điều dưỡng nhìn vào là dùng được ngay. Các khung giờ không có ca được để trống theo lưới giờ sạch sẽ, hoàn toàn không gắn thẻ gây rối mắt. Ở cột trái, Trưởng khoa có quyền ủy nhiệm cho một Thư ký khoa, như ở đây là điều dưỡng Phạm Thị Mai, hỗ trợ sắp lịch trong khoa mà không cần cấp quyền quản trị hệ thống."
>
> *(Bấm dừng tại `02:18`)*  
> "Thống kê bên trái cho thấy tuần này bác sĩ đang đảm nhận 6 ca, tổng 50 giờ với 2 ca trực đêm. Khi bấm vào một ca trực chiều, ngoài thông tin giờ và quy định bàn giao bắt buộc, bác sĩ xem được ngay danh sách đồng nghiệp cùng trực trong ca đó để tiện phối hợp."
>
> "Ngay bên dưới là phần ghi nhận kéo dài ca trực nếu gặp ca cấp cứu phát sinh. Khi chọn mốc vượt quá 30 phút, ví dụ tăng thêm 60 phút và gắn kèm lý do hồi sức cấp cứu, hệ thống tự động đánh dấu trạng thái chờ Trưởng khoa xét duyệt rồi mới tính phụ cấp."
>
> *(Cho chạy tiếp và dừng nhẹ tại `02:42`)*  
> "Người dùng có thể chuyển đổi linh hoạt giữa lịch Tuần, lịch Tháng hoặc xem dạng Danh sách. Ở dải cảnh báo màu vàng phía trên đang báo có hai ca quá giờ cần xử lý. Trưởng khoa mở bảng duyệt ngay tại lịch và phê duyệt cho ca vượt 35 phút do bàn giao người bệnh nặng của điều dưỡng Lê Thanh Hương và ca vượt 45 phút hồi sức cấp cứu của bác sĩ Trịnh Minh Quân. Duyệt xong là cảnh báo tự động xóa."

---

## PHẦN 6: XẾP CA ĐƠN LẺ, HÀNG LOẠT NÉ NGHỈ BÙ VÀ XOAY KÍP TỰ ĐỘNG 24/7 (`02:56 - 04:58`)

*Đây là phân hệ thuật toán lõi của đồ án và video thao tác rất nhanh; bạn nên bấm dừng kỹ ở 3 mốc dưới đây.*

- **Điều khiển video:**
  - `02:56 - 03:20`: Xếp ca đơn lẻ (`hr.k`).
  - `03:21 - 03:45`: Xếp ca hàng loạt -> **`[BẤM DỪNG TẠI 03:32]`** ngay khi hiện thông báo tạo thành công 11 ca.
  - `03:46 - 04:58`: Tự động xoay kíp -> **`[BẤM DỪNG TẠI 04:05]`** (lúc cấu hình) và **`[BẤM DỪNG TẠI 04:28]`** (khi hiện kết quả 334 ca và bảng giải trình).
- **Thao tác trên màn hình:** `hr.k` tạo ca hành chính ngày 17/12 cho `BS B` -> tạo hàng loạt `16/12 - 31/12` bật né ngày nghỉ bù sau trực đêm -> chuyển tab Tự động xoay kíp (`3 ca 4 kíp / 2 ca 3 kíp / Kết hợp hành chính + trực đêm`), nhập định biên tối thiểu 2 bác sĩ - 2 điều dưỡng -> xem trước 334 ca trong `2,1 mili-giây`, kiểm tra giải trình, xuất bản lịch -> mở lịch của `BS Ngô Thị Lan Phương`.

> **Lời đọc:**
> **Bước 1 — Xếp ca đơn lẻ (`02:56 - 03:20`):**  
> "Quay trở lại tài khoản Phòng Nhân sự, em xin trình bày ba cách xếp lịch linh hoạt của hệ thống. Đầu tiên là xếp một ca đơn lẻ: em chọn Bác sĩ Nguyễn Văn B, loại ca Khám bệnh hành chính ngày 17 tháng 12 rồi xác nhận. Khi bấm vào nút Xem trên lịch, hệ thống mở thẳng sang đúng lịch của Bác sĩ B và mũi tên đỏ chỉ vào ca mới vừa thêm."
>
> **Bước 2 — Xếp lịch hành chính hàng loạt tự động né ngày nghỉ bù (`03:21 - 03:45`):**  
> *(Bấm dừng tại `03:32`)*  
> "Cách thứ hai là xếp ca hành chính hàng loạt từ ngày 16 đến hết ngày 31 tháng 12 từ thứ Hai đến thứ Sáu. Điểm giải quyết đúng thực tế bệnh viện ở đây là tùy chọn Tự động bỏ qua ngày nghỉ bù 24 giờ sau ca trực đêm. Tổng chuỗi ngày làm việc có 12 ngày, nhưng khi bấm tạo, hệ thống chỉ sinh ra 11 ca hợp lệ và tự động né ngày nào trùng giờ hoặc ngày bác sĩ vừa trực trắng đêm hôm trước để đảm bảo sức khỏe nhân viên y tế. Mở lại lịch Tuần và lịch Tháng đều thấy các ca được chèn ngay ngắn, không bị đè ca."
>
> **Bước 3 — Tự động xoay kíp 24/7 (`03:46 - 04:58`):**  
> *(Bấm dừng tại `04:05` khi thấy đầy đủ các ô cấu hình)*  
> "Ở cấp độ tự động hoàn toàn là công cụ Xoay kíp 24 trên 7. Hệ thống hỗ trợ sẵn ba mô hình thực tế của bệnh viện: ba ca bốn kíp, hai ca ba kíp, và mô hình kết hợp giờ hành chính với trực đêm. Ngoài ra có tính năng lưu nháp tự động để phòng trường hợp lỡ tay tắt trình duyệt giữa chừng vẫn khôi phục lại được phiên xếp lịch."
>
> "Tại đây, em chọn Khoa Hồi sức Tích cực, đặt định biên tối thiểu mỗi ca phải đủ 2 bác sĩ và 2 điều dưỡng; bật tự động bù người nếu phát hiện lịch nghỉ phép hay chưa đủ 24 giờ nghỉ sau trực đêm; đồng thời khóa quy tắc chặn xoay ca quá gấp dưới 11 giờ từ ca chiều 21 giờ sang ca sáng 7 giờ hôm sau. Người dùng cũng có thể loại trừ riêng các ngày nghỉ lễ hoặc khóa ngày bận cá nhân cho từng bác sĩ."
>
> *(Cho chạy tiếp và bấm dừng tại `04:28` khi hiện bảng 334 ca)*  
> "Khi bấm Xem trước lịch, chỉ mất 2,1 mili-giây, hệ thống đã phân bổ xong 334 ca trực. Điều đáng chú ý là hệ thống không đóng hộp kín mà giải trình rõ ràng bằng tiếng Việt ở từng ca bù khuyết: ví dụ bác sĩ A bị bỏ qua do mới nghỉ được 14 giờ chưa đủ 24 giờ hồi phục bắt buộc, nên hệ thống chọn bác sĩ B có tổng số ca đêm tích lũy tương đương vào thay. Em rà soát nhanh qua các bảng phủ ca, bảng cân bằng công việc giữa các bác sĩ, cho kiểm tra ràng buộc trên máy chủ rồi bấm Xuất bản. Cuối đoạn, khi mở sang lịch cá nhân của Bác sĩ Ngô Thị Lan Phương, toàn bộ kíp trực đêm và trực ngày đều đã lên lịch đồng bộ."

---

## PHẦN 7: TRUNG TÂM ĐIỀU ĐỘNG KHẨN CẤP VÀ LEO THANG LIÊN KHOA (`04:59 - 07:20`)

*Đây là điểm nhấn nổi bật nhất về quy trình xử lý sự cố thực tế; nên dừng 2 lần để hội đồng thấy rõ cơ chế tự động chuyển người và gọi đồng thời.*

- **Điều khiển video:**
  - `04:59 - 05:54`: Điều động Mức 1 nội bộ khoa với `dr.b` -> **`[BẤM DỪNG TẠI 05:42]`**.
  - `05:55 - 07:20`: Chuyển sang Giám đốc `director` leo thang Mức 2 liên khoa -> **`[BẤM DỪNG TẠI 06:48]`** (sau đó cho chạy đến `07:13` xem kết quả trên Dashboard Giám đốc).
- **Thao tác trên màn hình:** Bấm nút đỏ `Surge Dispatch` -> kích hoạt lệnh gọi `#1 Huỳnh Đăng Khoa` -> bấm `Declined` (từ chối) -> tự nhảy sang `#2 Phan Hải Yến` (bấm `Arrive 15m`) -> đăng nhập `director` -> mở thanh đỏ `Dispatch Cockpit` -> bấm `Escalate to Level 2` chọn gọi cùng lúc 3 người -> giả lập `Khánh Linh` không nghe máy và `Trịnh Minh Quân` từ chối -> tự động kéo thêm `BS Trần Minh Tuấn` từ Khoa Ngoại Tổng hợp -> xem Trang chủ Giám đốc hiện 4 ca gắn nhãn đỏ `Dispatch`.

> **Lời đọc:**
> **Giai đoạn 1 — Điều động khẩn cấp nội bộ khoa (`04:59 - 05:54`):**  
> "Khi khoa gặp ca cấp cứu quá tải hoặc báo động đỏ nội viện, Trưởng khoa bấm nút Điều động khẩn cấp màu đỏ. Bên trong đã chuẩn bị sẵn bốn kịch bản tình huống để kích hoạt ngay trong vài giây. Khi phát lệnh, hệ thống sắp xếp sẵn danh sách nhân sự đang sẵn sàng tại khoa và tự động gọi trước cho người đứng đầu danh sách là điều dưỡng Huỳnh Đăng Khoa."
>
> *(Bấm dừng tại `05:42` sau khi mũi tên đỏ hiện ra)*  
> "Khi em giả lập thao tác người số một bấm Từ chối nhận lệnh, hệ thống lập tức tự động chuyển cuộc gọi sang người dự phòng số hai là điều dưỡng Phan Hải Yến mà không cần Trưởng khoa phải gọi lại bằng tay. Khi nhân sự xác nhận có mặt sau 15 phút, hệ thống tự kích hoạt một ca tăng cường 4 tiếng, đồng thời gắn thanh cảnh báo màu đỏ chạy đồng hồ theo dõi trực tiếp ở đỉnh màn hình."
>
> **Giai đoạn 2 — Ban Giám đốc leo thang liên khoa (`05:55 - 07:20`):**  
> *(Chuyển tài khoản Giám đốc và bấm dừng tại `06:48`)*  
> "Khi sự cố vượt quá khả năng nội bộ khoa, Ban Giám đốc — ở đây là tài khoản Giám đốc Nguyễn Thành Long — mở lại bảng điều hành từ thanh cảnh báo đỏ và bấm Leo thang lên Mức 2. Lúc này, thay vì gọi từng người một, Giám đốc có thể tích chọn nhiều bác sĩ, điều dưỡng cùng lúc để gọi song song nhằm rút ngắn tối đa thời gian ứng cứu."
>
> "Như trên màn hình, khi một bác sĩ không nghe máy và một bác sĩ khác bấm từ chối, hàng đợi tự động mở rộng sang khoa khác để điều động thêm Bác sĩ Trần Minh Tuấn từ Khoa Ngoại Tổng hợp sang chi viện. Toàn bộ lịch sử từng cuộc gọi được ghi dấu thời gian ở cột bên phải. Khi quay ra Trang chủ của Giám đốc lúc `07:13`, cả bốn nhân sự nhận lệnh tăng cường đều hiển thị rõ trong danh sách đang trực toàn viện."

---

## PHẦN 8: CHẤM CÔNG RA VÀO CA VÀ BÀN GIAO LÂM SÀNG (`07:21 - 08:31`)

- **Điều khiển video:** Bấm phát từ `07:21` đến `08:31`. Có thể **`[BẤM DỪNG TẠI 08:18]`** để giới thiệu kỹ 4 hình thức lưu sổ bàn giao ca trực.
- **Thao tác trên màn hình:** Tài khoản `dr.b` vào Chấm công (`/attendance`: chọn `Kiosk Station` -> bấm `Clock In` -> bấm `Record Clock-Out & Handover`) -> sang Sổ Bàn giao (`/handovers`: ký duyệt biên bản `#d5acc9a2` của `Hoàng Đức Anh`, lọc theo loại sổ, mở popup Tạo mới bấm xem đủ 4 loại sổ).

> **Lời đọc:**
> **Phần Chấm công (`07:21 - 08:01`):**  
> "Quay lại các thao tác hằng ngày ở khoa, em chuyển sang màn hình Chấm công bằng tài khoản Bác sĩ B. Đồng hồ hiển thị được đồng bộ chuẩn từ máy chủ để tránh việc tự chỉnh giờ trên thiết bị cá nhân. Khi chọn chấm công qua quầy Kiosk và bấm Vào ca, hệ thống ghi nhận ngay trạng thái đi đúng giờ hay vào muộn. Lúc hết ca, nhân sự bấm Kết thúc ca và Bàn giao, có thể khai báo thêm số phút làm ngoài giờ cấp cứu kèm mã bệnh án nếu ca trước đó bị kéo dài."
>
> **Phần Sổ Bàn giao Ca trực (`08:02 - 08:31`):**  
> "Liên kết chặt với chấm công là Sổ Bàn giao Ca trực gồm hơn 600 biên bản đang được lưu trữ. Em mở thử một biên bản đang chờ ký nhận của điều dưỡng Hoàng Đức Anh: trước khi ký xác nhận, người nhận ca tiếp theo phải kiểm tra ba hạng mục bắt buộc gồm máy móc thiết bị y sinh, hồ sơ bệnh án y lệnh và tài sản người bệnh."
>
> *(Bấm dừng nhanh tại `08:18`)*  
> "Khi bấm lập biên bản bàn giao mới, hệ thống được thiết kế rất sát thực tế tại các bệnh viện Việt Nam khi hỗ trợ tới bốn cách lưu hồ sơ: ghi khai báo định danh quyển sổ giấy vật lý đang đặt tại khoa, tải trực tiếp ảnh chụp trang sổ đã có chữ ký tay hai bên, đính kèm đường dẫn bệnh án điện tử, hoặc gõ ghi chú trực tiếp với nút chèn nhanh mẫu bàn giao chuẩn bốn bước Tình huống - Bệnh sử - Đánh giá - Đề xuất."

---

## PHẦN 9: SỔ GIAO BAN TOÀN VIỆN VÀ KHOA PHÒNG (`08:32 - 08:57`)

- **Điều khiển video:** Bấm phát từ `08:32` đến `08:57`.
- **Thao tác trên màn hình:** Vào Sổ Giao ban (`/briefings`), mở xem chi tiết một biên bản giao ban Khoa Hồi sức, lọc theo cấp Toàn viện / Khoa, mở xem hộp thoại Tạo mới.

> **Lời đọc:**
> "Ngay bên cạnh bàn giao ca là Sổ Giao ban hằng ngày theo đúng mô hình hai cấp gồm giao ban toàn bệnh viện và giao ban tại từng khoa. Khi mở chi tiết một biên bản giao ban khoa Hồi sức, ngoài nội dung kết luận điều hành và mã lưu sổ vật lý, hệ thống ghi rõ bốn chỉ số hoạt động trong 24 giờ qua gồm 6 ca cấp cứu, 4 ca nhập viện, 1 ca phẫu thuật và 0 ca tử vong. Khi tạo biên bản mới cũng hỗ trợ đính kèm ảnh chụp trang sổ giao ban đã có đầy đủ chữ ký lãnh đạo."

---

## PHẦN 10: GIAO Y LỆNH VÀ CÔNG VIỆC HẰNG NGÀY GIỮA HAI VAI TRÒ (`08:58 - 09:49`)

- **Điều khiển video:** Bấm phát từ `08:58` đến `09:49`. Có thể **`[BẤM DỪNG TẠI 09:34]`** lúc vừa tạo xong việc ở tài khoản Trưởng khoa, sau đó bấm phát xem Điều dưỡng F nhận việc ngay tức thì.
- **Thao tác trên màn hình:** `dr.b` vào Công việc hằng ngày (`/tasks`) -> tạo việc mới tên `test` giao cho điều dưỡng `Nguyễn Văn F` -> đăng xuất -> đăng nhập `rn.f` (`Nguyễn Văn F`) -> bấm `Start` rồi `Complete` công việc vừa nhận.

> **Lời đọc:**
> "Chuyển sang phân hệ Giao việc và Y lệnh hằng ngày. Giao diện gồm ba cột trạng thái Chờ làm, Đang làm và Đã hoàn tất, trong đó cột hoàn tất được rút gọn chỉ hiển thị tối đa sáu thẻ mới nhất để giữ màn hình luôn thoáng gọn."
>
> *(Tại `09:20 - 09:49`)*  
> "Em thử giao một công việc mới mang tên test cho điều dưỡng Nguyễn Văn F, chọn mức độ ưu tiên, chọn ca trực và thời hạn hoàn tất. Ngay lập tức em đăng xuất và đăng nhập vào đúng tài khoản của điều dưỡng F. Như quý thầy cô nhìn thấy, công việc vừa giao đã xuất hiện ngay ở cột Chờ làm của điều dưỡng. Điều dưỡng chỉ việc bấm Bắt đầu để chuyển trạng thái sang Đang thực hiện, và bấm Hoàn tất khi xong việc để Trưởng khoa theo dõi tiến độ theo thời gian thực."

---

## PHẦN 11: DANH BẠ NHÂN SỰ VÀ GIÁM SÁT CHỨNG CHỈ HÀNH NGHỀ (`09:50 - 10:10`)

- **Điều khiển video:** Bấm phát từ `09:50` đến `10:10`.
- **Thao tác trên màn hình:** `rn.f` vào Danh bạ (`/employees`), lọc khoa Hồi sức, mở xem hồ sơ `BS Nguyễn Văn B`, đổi qua lại dạng Thẻ và dạng Bảng, sang tab Chứng chỉ Hành nghề (`38` hồ sơ).

> **Lời đọc:**
> "Với tài khoản điều dưỡng, nhân sự vẫn có thể vào mục Danh bạ để lọc tìm đồng nghiệp theo từng khoa phòng, chuyển đổi mượt mà giữa dạng xem thẻ và dạng bảng có sắp xếp, phân trang để tra cứu thông tin chuyên môn khi cần hội chẩn. Ở tab Chứng chỉ hành nghề ngay bên cạnh, hệ thống tổng hợp nhanh tỷ lệ chứng chỉ đang hợp lệ so với số chứng chỉ sắp hết hạn trong vòng 60 ngày tới."

---

## PHẦN 12: XIN NGHỈ PHÉP VÀ QUY TRÌNH PHÊ DUYỆT HAI CẤP (`10:11 - 11:00`)

- **Điều khiển video:** Bấm phát từ `10:11` đến `11:00`.
- **Thao tác trên màn hình:** `rn.f` vào Nghỉ phép (`/leave`) -> xem số ngày phép còn lại -> tạo đơn xin nghỉ ốm nửa buổi sáng ngày 10/07 -> chuyển lại `dr.b` -> tab Duyệt cấp khoa (`Department Approvals`) -> bấm Duyệt (`Approve`) đơn của `Nguyễn Văn F` và Từ chối (`Reject`) đơn ngày 08/12 của `Vũ Thùy Linh`.

> **Lời đọc:**
> "Sang phần Nghỉ phép, hệ thống áp dụng quy trình phê duyệt hai cấp rất chặt chẽ. Đầu tiên điều dưỡng Nguyễn Văn F mở trang Nghỉ phép, xem ngay được quỹ phép còn lại của mình gồm phép ốm, phép năm và nghỉ không lương, sau đó nộp đơn xin nghỉ ốm nửa buổi sáng."
>
> "Khi em đăng nhập lại bằng tài khoản Trưởng khoa Nguyễn Văn B và mở mục Duyệt phép của khoa, toàn bộ các đơn chờ xử lý hiện lên rõ ràng. Trưởng khoa bấm Duyệt bước một cho đơn của điều dưỡng F, lúc này trạng thái chuyển sang Đã duyệt cấp khoa và tự động đẩy tiếp lên Phòng Nhân sự duyệt bước hai. Đồng thời, với đơn xin nghỉ của điều dưỡng Vũ Thùy Linh vào ngày khoa đang thiếu người trực hồi sức, Trưởng khoa bấm Từ chối kèm lý do cụ thể ngay trên bảng."

---

## PHẦN 13: ĐÁNH GIÁ KPI LÂM SÀNG THEO TRỌNG SỐ VAI TRÒ VÀ VĂN HÓA AN TOÀN (`11:01 - 12:24`)

*Phần này chứa nhiều logic hay rất dễ ghi điểm với hội đồng, nên dừng video ở lúc mở bảng chấm điểm của điều dưỡng.*

- **Điều khiển video:** Bấm phát từ `11:01` đến `12:24`. **`[BẤM DỪNG TẠI 11:47]`** khi mở khung chấm KPI của điều dưỡng `Nguyễn Văn F`.
- **Thao tác trên màn hình:** `dr.b` mở tab `Department KPI Evaluation` -> bấm tự động tính điểm tháng 12 cho 15 nhân sự khoa Hồi sức -> chỉnh điểm lưu cho `BS Nguyễn Văn B` (cập nhật 100/100 loại A) -> mở bảng đánh giá của điều dưỡng `Nguyễn Văn F`.

> **Lời đọc:**
> "Ở phần Đánh giá KPI hằng tháng tại khoa, thay vì Trưởng khoa phải tự tổng hợp từng bảng chấm công, hệ thống có nút Tự động tính điểm sơ bộ dựa trên dữ liệu có thật của tháng đó: bao gồm số ca đã trực, tỷ lệ đi làm đúng giờ và tỷ lệ hoàn thành sổ bàn giao ca của cả 15 nhân sự trong khoa."
>
> "Trưởng khoa chấm điểm và điều chỉnh trực tiếp cho từng người; như sau khi em lưu đánh giá cho Bác sĩ B, điểm số trong Hồ sơ cá nhân lập tức cập nhật lên 100 điểm đạt loại A."
>
> *(Bấm dừng tại `11:47` khi hiện bảng KPI của điều dưỡng Nguyễn Văn F)*  
> "Khi mở bảng chấm điểm của Điều dưỡng Nguyễn Văn F, có hai điểm rất thực tế ở đây. Thứ nhất, bộ trọng số của sáu nhóm tiêu chí được thiết kế riêng cho từng nhóm nghề: với điều dưỡng, phần Giao tiếp và Thái độ với người bệnh chiếm trọng số cao nhất là 25 phần trăm, trong khi bác sĩ sẽ đặt nặng hơn vào năng lực xử lý ca bệnh phức tạp. Thứ hai là phần ghi nhận sự cố y khoa theo văn hóa an toàn không trừng phạt: ví dụ thực tế như điều dưỡng kịp thời phát hiện sai lệch tốc độ bơm tiêm điện trước khi gây hại cho bệnh nhân, hệ thống phân loại đây là sự cố suýt xảy ra được ngăn chặn sớm và ghi nhận 0 điểm trừ, nhằm khuyến khích nhân viên trung thực báo cáo để cùng rút kinh nghiệm bảo vệ người bệnh."

---

## PHẦN 14: PHIẾU LƯƠNG CHI TIẾT, IN CHỨNG TỪ VÀ TÀI KHOẢN NGÂN HÀNG (`12:25 - 12:59`)

- **Điều khiển video:** Bấm phát từ `12:25` đến `12:59`. Có thể **`[BẤM DỪNG TẠI 12:34]`** (xem chi tiết bảng lương) và **`[12:41]`** (bản xem trước khi in).
- **Thao tác trên màn hình:** `dr.b` vào Tiền lương (`/payroll`) -> mở phiếu lương kỳ tháng 11/2026 (`29.368.000 đồng`) -> mở ô Báo sai sót -> bấm In phiếu lương (xuất đúng 2 trang A4 sạch) -> chuyển tab Tài khoản nhận lương (`BIDV`, che số tài khoản chỉ hiện `7891`) -> mở popup thêm `Vietcombank`.

> **Lời đọc:**
> "Tất cả dữ liệu từ số ca hành chính, giờ trực đêm, làm thêm cấp cứu và thưởng KPI cuối cùng sẽ hội tụ về phân hệ Tiền lương tính theo đơn vị tiền Việt Nam Đồng. Trên màn hình là phiếu lương tháng 11 của Bác sĩ B với mức thực nhận 29 triệu 368 nghìn đồng, bóc tách rõ ràng từ lương cơ bản 176 giờ, phụ cấp 24 giờ trực đêm, 8 giờ làm thêm, phụ cấp trực thường trú, thưởng KPI cho đến các khoản khấu trừ thuế thu nhập cá nhân và bảo hiểm bắt buộc."
>
> "Nếu phát hiện sai lệch số giờ trực, nhân sự có nút Báo sai sót ngay cuối phiếu để gửi đối soát lại với Kế toán và Nhân sự. Khi bấm In phiếu lương, trình duyệt tách riêng phần phiếu thành hai trang in khổ A4 sạch sẽ, loại bỏ hoàn toàn thanh điều hướng bên ngoài. Bên tab Tài khoản ngân hàng nhận lương, hệ thống tự động che các chữ số đầu chỉ giữ lại bốn số cuối để bảo mật thông tin cá nhân."

---

## PHẦN 15: TRUNG TÂM THÔNG BÁO VÀ CÀI ĐẶT HỆ THỐNG (`13:00 - 13:33`)

- **Điều khiển video:** Bấm phát từ `13:00` đến `13:33`. Có thể **`[BẤM DỪNG TẠI 13:26]`** nếu muốn nhấn mạnh tính năng cài ứng dụng Windows.
- **Thao tác trên màn hình:** Vào Thông báo (`/notifications` -> lọc và bấm Đánh dấu tất cả đã đọc) -> vào Cài đặt (`/settings` -> chuyển tiếng Việt/Anh, chỉnh mật độ bảng, bật tắt 4 loại cảnh báo, thử cài thành ứng dụng desktop trên Windows, xem tab Hồ sơ quyền hạn phiên hiện tại).

> **Lời đọc:**
> "Màn hình Thông báo gom toàn bộ cảnh báo khẩn, nhắc ký bàn giao, nhắc đánh giá KPI hay lệnh điều động vào một nơi có bộ lọc theo từng loại và nút Đánh dấu tất cả đã đọc."
>
> "Sang phần Cài đặt cá nhân, người dùng tùy chỉnh được ngôn ngữ, mật độ hiển thị bảng dữ liệu, bật tắt bốn nhóm thông báo tự động, và đặc biệt có thể cài đặt thẳng trang web thành một ứng dụng chạy riêng trên máy tính Windows giống phần mềm truyền thống. Ở tab cuối cùng, mỗi tài khoản có thể kiểm tra minh bạch thông tin phiên làm việc và toàn bộ danh sách quyền thao tác mà vai trò của mình được cấp."

---

## PHẦN 16: CHỨNG MINH CƠ SỞ DỮ LIỆU ĐÁM MÂY TIDB VÀ VẬN HÀNH TRÊN VERCEL (`13:34 - 14:24`)

*Đây là đoạn chốt rất thuyết phục chứng minh sản phẩm chạy trực tuyến trên hạ tầng cloud thật.*

- **Điều khiển video:** Bấm phát từ `13:34` đến `14:24`. **`[BẤM DỪNG TẠI 14:02]`** để chỉ vào cột mật khẩu đã mã hóa và **`[BẤM DỪNG TẠI 14:21]`** để xem nhật ký máy chủ.
- **Thao tác trên màn hình:** Mở trang quản trị TiDB Cloud (cụm AWS Singapore, biểu đồ truy vấn, mở SQL Editor chạy truy vấn bảng `accounts`) -> mở trang quản trị Vercel (`hospital-hrms.vercel.app`, biểu đồ lưu lượng tỷ lệ lỗi `0%`, mở tab `Logs` xem lịch sử xử lý từng yêu cầu `200`).

> **Lời đọc:**
> *(Tại `13:34 - 14:04` — TiDB Cloud)*  
> "Cuối cùng, để chứng minh toàn bộ hệ thống đang chạy trên dữ liệu thật và đảm bảo an toàn thông tin, em xin mở bảng quản trị của hệ cơ sở dữ liệu đám mây TiDB tương thích chuẩn MySQL đang đặt tại máy chủ Singapore. Biểu đồ này phản ánh lượng truy vấn thực tế vừa sinh ra trong lúc thao tác. Khi em truy vấn thử danh sách tài khoản người dùng trong cơ sở dữ liệu, quý thầy cô có thể thấy toàn bộ mật khẩu đều đã được mã hóa an toàn một chiều, hoàn toàn không lưu dạng chữ đọc được."
>
> *(Tại `14:05 - 14:24` — Vercel Deployment & Logs)*  
> "Song song đó, giao diện và tầng xử lý phía sau cũng được đưa lên môi trường trực tuyến tại tên miền chính thức `hospital-hrms.vercel.app` với tỷ lệ lỗi ghi nhận bằng 0 phần trăm. Mở phần Nhật ký hoạt động máy chủ theo thời gian thực cho thấy toàn bộ các thao tác vừa demo như lấy phiếu lương, xác nhận nghỉ phép hay đánh dấu thông báo đều trả về kết quả thành công chỉ sau vài trăm mili-giây."

---

## LỜI KẾT THÚC DEMO (ĐỌC SAU KHI VIDEO KẾT THÚC Ở `14:24`)

> **Lời đọc:**
> "Dạ trên đây là toàn bộ phần trình bày luồng hoạt động thực tế của hệ thống Quản trị Nhân sự Bệnh viện và Theo dõi Quy trình Lâm sàng. Em xin chân thành cảm ơn quý thầy cô và hội đồng đã lắng nghe, em xin phép sẵn sàng tiếp nhận câu hỏi và góp ý từ thầy cô ạ."
