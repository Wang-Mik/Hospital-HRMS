# Kich Ban Tu Quay Video Demo Do An (Full English UI - 12 den 14 Phut)

- **URL he thong online**: `https://hospital-hrms.vercel.app/login`
- **Ngon ngu giao dien**: **Full English** (bat nut `English` ngay tai man hinh dang nhap).
- **Loi thuyet minh goi y**: Tieng Viet ro rang, nhan manh tinh thuc te lam sang, an toan lao dong va quy che benh vien.
- **Bo tai khoan dung trong demo** (mat khau chung: `password123`):
  - `hr.k` (`HR_MANAGER` - Phong Ke Hoach Tong Hop `DEP-KHTH`, dieu phoi vien cap vien)
  - `dr.b` (`DEPARTMENT_HEAD` - Truong khoa ICU `DEP-HSTC`)
  - `rn.f` (`NURSE` - Dieu duong ICU `DEP-HSTC`, ung vien du bi so 2 trong Surge)
  - `dr.c` (`DOCTOR` - Bac si Noi khoa `DEP-NOI`, dung cho luong KPI ca nhan va kiem chung phan quyen RBAC)

---

## Meo Chuan Bi Truoc Khi Bam Quay (30 giay)
1. Mo **2 cua so trinh duyet Chrome** dat che do Toan man hinh `1920x1080` (hoac `Alt+Tab` giua **Chrome Thuong** cho `hr.k` va **Chrome An danh / Incognito** cho `dr.b` -> `rn.f` -> `dr.c` de chuyen vai tro tuc thi, khong ton thoi gian dang nhap lai nhieu lan).
2. Vao `https://hospital-hrms.vercel.app/login`, bam nut **`English`** o chan form dang nhap truoc khi bam ghi hinh.
3. Kiem tra chac chan khong co phien Surge nao dang treo truoc khi quay (neu vao `Surge Dispatch` -> chon `DEP-HSTC` thay nut `Close session`, hay dong phien truoc).

---

## PHAN MO DAU (Khoang 45 giay): Song Ngu & Dashboard Thoi Gian Thuc

| Buoc | Trang / URL | Thao Tac Bam Nut Cu The | Loi Noi Goi Y (Thuyet Minh) |
| :--- | :--- | :--- | :--- |
| 0.1 | `/login` | Chi chuot vao nut chuyen ngu **`English`** -> nhap `hr.k` / `password123` -> bam **`Sign In`**. | "Kinh thua quy thay co, day la he thong Hospital HRMS dang chay truc tuyen tren moi truong cloud. Em chuyen toan bo giao dien sang chuan tieng Anh va dang nhap bang tai khoan Quan ly Nhan su cap vien (`hr.k`)." |
| 0.2 | `/` (`Dashboard`) | Dung chuot luot qua cac the chi so KPI va bieu do tren **`Dashboard`** khoang 15-20s. | "Tai man hinh Dashboard, toan bo so lieu ve nhan su dang hoat dong, ca truc 24/7 va canh bao chung chi hanh nghe deu duoc truy van truc tiep tu co so du lieu thuc te, khong dung so lieu ao." |

---

## MODULE 1 (Khoang 4.5 - 5 Phut): Xep Ca Nhanh, Lich Google Calendar 24/7 & Strategy Benchmark
*(Luu y theo ke hoach da chot: Bo qua tab `Shift List` / Deliberate Review, tap trung vao tinh linh hoat Google Calendar, Keo dai ca cap cuu va Auto-Rotate + Benchmark `S0..S3`)*

### Flow 1A: Giao dien Lich Google Calendar 24/7 (`hr.k`)
| Buoc | Trang / URL | Thao Tac Bam Nut Cu The | Loi Noi Goi Y |
| :--- | :--- | :--- | :--- |
| 1.1 | Menu trai -> **`Work & Shift Schedule`** (`/shifts`) | Dang o tuan hien tai (`December 2026`). Bam nut **`<`** (mui ten lui tuan o goc tren ben canh nut `Today`) **3 lan** de lui ve tuan **`November 16 - 22, 2026`** noi co day du du lieu ca truc da seed. | "He thong thiet ke lich cong tac theo chuan Google Calendar Web voi khung gio GMT+07 va chi thi thoi gian thuc. Ngay nao khong co ca truc duoc de trong sach se, khong nhoi nhet the 'Nghi ngoi'." |
| 1.2 | `/shifts` | Tren thanh cong cu goc phai: lan luot bam **`Month`** (xem 5s) -> **`Agenda`** (xem 5s) -> bam lai **`Week`**. Co the chi vao sidebar trai (`MY CALENDARS`) va dropdown chon nhan su phia tren. | "Nguoi dung co the chuyen linh hoat giua che do Tuan, Thang va Lich bieu Agenda, phan mau theo tung loai ca va ho tro loc theo tung chuc danh lam sang nhu BS, MD, PhD, RN." |

### Flow 1B: Uy quyen Thu ky Khoa & Keo dai ca cap cuu (`dr.b`)
| Buoc | Trang / URL | Thao Tac Bam Nut Cu The | Loi Noi Goi Y |
| :--- | :--- | :--- | :--- |
| 1.3 | Cua so 2 (hoac goc phai -> **`Sign Out`** -> Login `dr.b` / `password123`) | Vao **`Work & Shift Schedule`** (`/shifts`). O sidebar trai, bam nut **`Appoint Ward Secretary`**. Xem hop thoai uy quyen khoang 8s roi bam **`Cancel`**. | "Chuyen sang vai tro Truong khoa ICU (`dr.b`). He thong cho phep Truong khoa uy quyen cho mot Thu ky Khoa de ho tro sap xep lich cong tac ma van kiem soat quyen phe duyet." |
| 1.4 | `/shifts` (`dr.b`) | Bam nut **`<`** (lui tuan) **3 lan** ve tuan **`November 16 - 22, 2026`**. Chi vao the do **`Executive On-Call (cont.) 00:00 - 07:30`** de thay ca dem tach nua qua 0h, sau do **bam vao 1 the ca truc bat ky** (vi du `Outpatient Clinical Hours`). | "Day la ca truc dem xuyen ngay duoc tach tu dong qua moc 00:00 gio. Khi phat sinh ca cap cuu keo dai sau gio truc, bac si hoac Truong khoa chi can mo chi tiet ca..." |
| 1.5 | Shift Detail Modal | Bam nut **`+ Extend shift`** -> chon preset **`Cardiac Arrest CPR`** (+60 phut) -> chi vao canh bao **`Pending Dept Head Approval (> 30m)`** -> bam **`Close`**. | "...chon `+ Extend shift` voi cac mau co san nhu `Cardiac Arrest CPR`. Neu vuot qua 30 phut, he thong tu dong danh dau cho Truong khoa xac nhan de tinh gio lam them va che do." |

### Flow 1C: Rapid Roster Studio & Auto-Rotate Benchmark (`hr.k`, bo qua Deliberate Review)
| Buoc | Trang / URL | Thao Tac Bam Nut Cu The | Loi Noi Goi Y |
| :--- | :--- | :--- | :--- |
| 1.6 | Quay lai cua so `hr.k` -> `/shifts` | O sidebar trai, bam nut xanh **`+ Create Shift`** -> he thong chuyen sang **`/hr?tab=roster_studio`** (`24/7 Shift & Roster Studio`). | "Quay lai tai khoan HR (`hr.k`) va mo `Roster Studio`. Giao dien duoc chia lam 3 che do xep ca nhanh." |
| 1.7 | `/hr?tab=roster_studio` | Dung o tab **`Single Shift`** khoang 8s -> bam tab **`Recurring Batch Schedule`** khoang 10s (chi vao chon thu trong tuan va kiem tra quy tac nghi ngoi). | "HR co the xep ca don le (`Single Shift`) hoac rai lich dinh ky hang loat (`Recurring Batch Schedule`) kem kiem tra rang buoc gio nghi giua hai ca." |
| 1.8 | `/hr?tab=roster_studio` | Bam tab **`Auto-Rotate (3-Shift 4-Team)`** -> o dropdown Khoa chon **`Khoa Hồi Sức Tích Cực & Chống Độc (ICU) (DEP-HSTC)`** -> bam **`Preview Rotation Schedule`**. | "Diem nhan cua Module 1 la bo giai thuat `Auto-Rotate 3 ca 4 kip`. Khi chon khoa ICU va bam xem truoc, thuat toan kiem tra dong thoi dieu kien Chung chi hanh nghe va quy tac nghi 24h sau truc dem." |
| 1.9 | Rotation Confirmation Sheet | Bo qua tab `Shift List` -> bam thang vao **`Coverage Matrix`** (xem 10s) -> bam **`Workload & Fairness`** (xem 10s) -> bam **`Strategy Benchmark`**. | "Em xin phep bo qua danh sach tung dong de di thang vao cac bang phan tich: `Coverage Matrix` de nhin lo hong nhan luc theo ngay/ca, `Workload & Fairness` de kiem tra do cong bang so ca dem, va `Strategy Benchmark` doi chung 4 chien luoc `S0` den `S3` tren cung bo rang buoc `C1..C5`." |

---

## MODULE 2 (Khoang 4.5 - 5 Phut): Trung Tam Dieu Dong Khan Cap Đa Tang (Surge Dispatch Command Center)
*(Luu y quan trong khi quay bang tai khoan `hr.k`: `hr.k` thuoc Phong KHTH `DEP-KHTH` khong co bac si truc tiep, vi vay ngay khi mo modal `Surge Dispatch` phai doi `Target Department` sang **`DEP-HSTC`**!)*

### Flow 2A: Cham diem 4 tru cot, Loc lien khoa & Multi-Role Team
| Buoc | Trang / URL | Thao Tac Bam Nut Cu The | Loi Noi Goi Y |
| :--- | :--- | :--- | :--- |
| 2.1 | `/shifts` (`hr.k`) | Bam nut do **`Surge Dispatch`** o sidebar trai -> modal `Emergency Surge Dispatch` mo ra. | "Chuyen sang Module 2: Dieu dong nhan luc khan cap 24/7 khi khoa lam sang qua tai dot xuat." |
| 2.2 | `Surge Dispatch` Modal | O o **`Target Department`**, chon **`Khoa Hồi Sức Tích Cực & Chống Độc (ICU) (DEP-HSTC)`**. O o **`Alert Severity`**, doi tu Level 1 sang **`Level 2 - Cross-Dept Disaster`** (hoac muc 2 trong danh sach) de hien thi nguon lien khoa. | "Tai day, he thong khong dung thang diem 100 cam tinh ma cham theo thu tu uu tien tu dien 4 tru cot va tu dong loai bo nhan su het han CCHN hoac chua du 24h nghi sau ca dem." |
| 2.3 | `Surge Dispatch` Modal | Bam nut loc **`Cross-dept`** (xem danh sach lien khoa va nhan `Donor Risk`) -> bam lai **`All`** -> bam nut **`Ranking Rationale`** ben phai thanh trang thai ung vien de mo phan giai thich 4 tru cot. | "Khi chuyen sang muc do 2, he thong mo rong pool lien khoa, hien thi canh bao rui ro thieu hut tai khoa nguon (Donor Dept Risk), gioi han 200 gio tang ca va phu cap uoc tinh theo Nghi dinh 73." |
| 2.4 | `Surge Dispatch` Modal | Bam tab **`Multi-Role Team`** o phia tren modal (xem to hop Bac si + Dieu duong + Ky thuat vien, ETA va tong phu cap) -> bam quay lai tab **`Dispatch`**. | "Ngoai goi don le, tab `Multi-Role Team` con lap nhanh ca kip da vai tro gom Bac si, Dieu duong va KTV chi trong mot cu click." |

### Flow 2B: Phat lenh Level 1 & Co che Auto-Fallback khi "No answer"
| Buoc | Trang / URL | Thao Tac Bam Nut Cu The | Loi Noi Goi Y |
| :--- | :--- | :--- | :--- |
| 2.5 | Tab `Dispatch` Modal | Chuyen **`Alert Severity`** ve lai **`Level 1 - In-Department`**. Doi danh sach tai xong (Rank `#1` la **`EMP-DOC-001`** duoc chon san). Bam nut do **`Launch dispatch`** o goc duoi ben phai. | "Bay gio em thu phat lenh dieu dong Muc 1 cho ung vien hang #1 trong noi bo khoa ICU." |
| 2.6 | Active Command View | Chi vao hop **`Contacting`** va **`Automated Fallback Queue`** -> bam nut vang **`No answer`**. | "Gia su cuoc goi toi ung vien hang #1 khong nghe may. Khi dieu phoi vien bam `No answer`..." |
| 2.7 | Active Command View | Chi vao dong thong bao xanh **`Automatically promoted next standby candidate`**, cot **`Call Timeline`** ben phai (`UNREACHABLE` -> `CALLING`) va ten nguoi duoc day len trong hop `Contacting` (vi du **`EMP-NUR-001` - Nguyen Van F**, tai khoan **`rn.f`**). Bam **`Close (keep active)`**. | "...he thong tu dong ghi log cuoc goi va day ung vien du bi so 2 (`EMP-NUR-001`) len trang thai cho xac nhan." |

### Flow 2C: Chuyen sang Nhan su Duoc Dieu Dong & Xac nhan SLA 15 Phut
| Buoc | Trang / URL | Thao Tac Bam Nut Cu The | Loi Noi Goi Y |
| :--- | :--- | :--- | :--- |
| 2.8 | Cua so 2 (Login dung tai khoan ung vien dang hien o `Contacting`, mac dinh la **`rn.f`** / `password123`) | Vao **`Work & Shift Schedule`** (`/shifts`). Cho khoang 2s de thanh canh bao do (**Live Surge Alert Banner** kem dong ho dem nguoc SLA 15 phut) xuat hien tren dau trang. Bam nut **`Accept (15m)`**. | "Day la goc nhin phia nhan su lam sang duoc dieu dong (`rn.f`). Ngay tren giao dien se bat len bang canh bao do kem dong ho SLA 15 phut de nhan su xac nhan truc tiep." |

### Flow 2D & 2E: Leo thang Level 2, Dong Phien Sach & Analytics Benchmark (`hr.k`)
| Buoc | Trang / URL | Thao Tac Bam Nut Cu The | Loi Noi Goi Y |
| :--- | :--- | :--- | :--- |
| 2.9 | Quay lai cua so `hr.k` -> `/shifts` | Bam **`Surge Dispatch`** -> chon **`Target Department`** la **`DEP-HSTC`** -> chi vao trang thai xanh **`Accepted (<= 15m)`** va **`Confirmed ETA within 15 min`**. | "Quay ve Cockpit cua HR (`hr.k`): trang thai da cap nhat theo thoi gian thuc thanh `Accepted <= 15m` va tu dong kich hoat ca truc tang cuong tren lich." |
| 2.10 | Active Command View | Bam nut **`Escalate to Level 2`** (xac nhan mo rong kich ban lien khoa neu can chi vien them) -> bam **`Close session`** -> nhap/giu ghi chu va bam **`Confirm close`**. | "Sau khi tinh huong duoc kiem soat, dieu phoi vien co the bam leo thang neu thieu nguoi hoac bam `Close session` de dong phien sach se." |
| 2.11 | `Surge Dispatch` Modal | Sau khi dong phien, chon lai **`DEP-HSTC`** (neu can), roi bam tab **`Analytics & Benchmark`**. Chi vao cac chi so `SLA Compliance`, `Blocked unsafe calls` so sanh voi `Manual Phone Tree` -> bam **`Close`**. | "Tab `Analytics & Benchmark` doi chung hieu qua giua thuat toan dieu phoi co kiem tra an toan voi cach goi thu cong (`Manual Phone Tree`), cho thay so cuoc goi vi pham CCHN hay thieu gio nghi da duoc chan ve 0." |

---

## MODULE 3 (Khoang 3 - 3.5 Phut): Quan Tri KPI Lam Sang Theo Vai Tro & Phan Quyen RBAC

### Flow 3A & 3B: Tinh KPI Tu Dong & Phan Loai Su Co Khong Trung Phat (`hr.k`)
| Buoc | Trang / URL | Thao Tac Bam Nut Cu The | Loi Noi Goi Y |
| :--- | :--- | :--- | :--- |
| 3.1 | Menu trai -> **`HR Management`** -> Tab **`Monthly KPI Reviews`** (`/hr?tab=monthly_kpis`) | O o chon thang (`input[type="month"]`), chon **`2026-11`** (thang co du lieu ca truc va cham cong thuc te) -> bam **`Auto-Compute KPIs`**. | "Module cuoi cung la Quan tri KPI lam sang. Khi chon thang 11/2026 va bam `Auto-Compute KPIs`, he thong tu dong tong hop khoi luong ca, ty le dung gio va ty le ban giao ca tu log he thong." |
| 3.2 | `/hr?tab=monthly_kpis` | Bam nut **`Score`** o dong cua mot nhan su (vi du Bac si hoac Dieu duong) -> mo modal cham diem. Chi vao ma tran trong so theo vai tro va muc **`2. Medical Incident & Error Classification`**. | "He thong ap dung ma tran trong so khac nhau cho tung nhom vai tro. Dac biet o phan phan loai su co y khoa theo triet ly Safety-II..." |
| 3.3 | KPI Evaluation Modal | Thu chon dropdown **`Near-miss caught and prevented in time (No deduction)`** (diem tru giu o `0`) -> sau do thu doi sang **`Individual negligence / protocol breach (Points deducted)`** de thay su khac biet muc tru diem -> bam **`Cancel`** de khong luu sai lech du lieu. | "...neu nhan su phat hien som va ngan chan su co can ke (`Near-miss`), he thong khuyen khich bao cao va khong tru diem; chi tru diem khi xac dinh sai sot chu quan do vi pham quy trinh ca nhan." |

### Flow 3C: Giao dien Tu Phuc Vu cua Bac si & Chung minh Bao mat RBAC (`dr.c`)
| Buoc | Trang / URL | Thao Tac Bam Nut Cu The | Loi Noi Goi Y |
| :--- | :--- | :--- | :--- |
| 3.4 | Cua so 2 (`Sign Out` -> Login **`dr.c`** / `password123`) | O menu trai, bam **`Personal Profile`** (`/profile`) -> bam tab **`Monthly Clinical KPI Rating`**. Chi vao bang diem `91.50 / 100 - Grade A (Excellent)` va lich su khen thuong/ky luat. | "O goc do Bac si lam sang (`dr.c`), nhan su chi duoc xem ho so nang luc va bang diem KPI ca nhan cua chinh minh trong muc `Personal Profile`." |
| 3.5 | `/profile` -> **`Payroll`** (`/payroll`) | Bam vao muc **`Payroll`** o menu trai (hoac mo DevTools -> tab Network thu goi `/api/payroll/runs` de thay ma **`403 Forbidden`** neu muon chung minh tang API). Sau do ket thuc bang cach tro ve `Dashboard`. | "Khi thu truy cap vao phan vung du lieu nhay cam nhu Bang luong he thong hay API quan tri cua HR, co che phan quyen RBAC chan dung quyen va chi tra ve pham vi duoc phep. Em xin cam on quy thay co da theo doi." |
