# Hospital Human Resources Management System (HRMS) with Work Process Tracking

Hệ thống quản lý nhân sự và theo dõi quy trình làm việc tại bệnh viện: quản lý hồ sơ nhân viên, chứng chỉ hành nghề, phân ca trực 24/7, chấm công, bàn giao ca trực, công việc hàng ngày, nghỉ phép và tính lương.

---

## Tài Liệu Hướng Dẫn
***English Below***

- **[Hướng Dẫn Khởi Chạy & Vận Hành (`docs/USER_GUIDE.md`)](./docs/USER_GUIDE.md)** — Hướng dẫn cài đặt môi trường, khởi tạo cơ sở dữ liệu và chạy hệ thống.

---

## Cấu Trúc Dự Án

| Phân hệ | Thư mục | Cổng | Mô tả chức năng |
| :--- | :--- | :---: | :--- |
| **Backend** | [`backend/`](./backend/) | `4000` | Cung cấp REST API, xác thực người dùng, phân quyền, kết nối MySQL và tài liệu Swagger (`/api-docs`). |
| **Frontend** | [`frontend/`](./frontend/) | `5173` | Giao diện web quản lý nhân sự và quy trình công việc, hỗ trợ song ngữ Việt – Anh. |
| **Scripts** | [`scripts/`](./scripts/) | — | Các script tạo dữ liệu mẫu và kiểm tra hệ thống. |

---

## Hướng Dẫn Khởi Chạy Nhanh (Quick Start)

### 1. Cài đặt phụ thuộc
```bash
npm install
```

### 2. Khởi tạo Cơ sở dữ liệu & Nạp dữ liệu mẫu
Đảm bảo MySQL 8.0 đang chạy, sau đó thực thi:
```bash
npm run db:migrate
npm run db:seed
```

### 3. Khởi chạy Backend (Port 4000)
```bash
npm start
```
- **Swagger API UI**: [http://localhost:4000/api-docs](http://localhost:4000/api-docs)
- **Health Check**: [http://localhost:4000/api/health](http://localhost:4000/api/health)

### 4. Khởi chạy Frontend (Port 5173)
```bash
# Chế độ phát triển (Development)
cd frontend && npm run dev

# Hoặc đóng gói & chạy bản Production
cd frontend && npm run build && npm run preview
```
- **Giao diện ứng dụng**: [http://localhost:5173](http://localhost:5173)

### 5. Chạy Kiểm thử Tự động
```bash
npm test
```

---

## Tài Khoản Đăng Nhập Hệ Thống

Hệ thống hỗ trợ đầy đủ 17 vai trò phân quyền (RBAC). Dưới đây là danh sách các tài khoản theo từng nhóm chức danh (đối với Bác sĩ và Y tá / Điều dưỡng chỉ liệt kê 1 tài khoản đại diện):

| Nhóm / Vai Trò | Mã Vai Trò (`role_code`) | Tên Đăng Nhập | Mật Khẩu | Đơn Vị / Ghi Chú |
| :--- | :--- | :---: | :---: | :--- |
| **Quản trị Hệ thống** | `SUPER_ADMIN` | `admin` | `admin123` | Quản trị toàn hệ thống (`DEP-KHTH`) |
| **Giám đốc Bệnh viện** *(Ban Giám Đốc)* | `HOSPITAL_DIRECTOR` | `director` | `password123` | Ban Giám Đốc (`DEP-BGD`) |
| **Phó Giám đốc Bệnh viện** *(Ban Giám Đốc)* | `VICE_DIRECTOR` | `vice.director` | `password123` | Ban Giám Đốc (`DEP-BGD`) |
| **Quản trị CNTT** | `IT_ADMIN` | `it.admin` | `password123` | Hạ tầng & bảo mật (`DEP-KHTH`) |
| **Trưởng phòng TCCB** | `HEAD_OF_HR` | `head.hr` | `password123` | Phòng Tổ chức Cán bộ (`DEP-TCCB`) |
| **Quản lý Nhân sự** | `HR_MANAGER` | `hr.k` | `password123` | Điều phối nhân sự & lương (`DEP-KHTH`) |
| **Chuyên viên Nhân sự** | `HR_STAFF` | `hr.staff` | `password123` | Nghiệp vụ hồ sơ & chấm công (`DEP-TCCB`) |
| **Trưởng phòng KHTH** | `HEAD_OF_GENERAL_PLANNING` | `head.khth` | `password123` | Phòng Kế hoạch Tổng hợp (`DEP-KHTH`) |
| **Trưởng phòng Điều dưỡng** | `HEAD_OF_NURSING` | `head.dd` | `password123` | Phòng Điều dưỡng Viện (`DEP-DD`) |
| **Kế toán Tiền lương** | `ACCOUNTANT` | `acc.tckt` | `password123` | Phòng Tài chính Kế toán (`DEP-TCKT`) |
| **Trưởng khoa (ICU)** | `DEPARTMENT_HEAD` | `dr.b` | `password123` | Khoa Hồi sức Tích cực & Chống độc (`DEP-HSTC`) |
| **Trưởng khoa (Khám bệnh)** | `DEPARTMENT_HEAD` | `head.khb` | `password123` | Khoa Khám bệnh & Cấp cứu Ban đầu (`DEP-KHB`) |
| **Điều dưỡng trưởng** | `CHIEF_NURSE` | `nurse.hanh` | `password123` | Điều dưỡng trưởng (`DEP-KHB`) |
| **Bác sĩ** *(đại diện)* | `DOCTOR` | `dr.c` | `password123` | Khoa Nội Tổng hợp (`DEP-NOI`) |
| **Y tá / Điều dưỡng** *(đại diện)* | `NURSE` | `rn.f` | `password123` | Khoa Hồi sức Tích cực (`DEP-HSTC`) |
| **Kỹ thuật viên** | `TECHNICIAN` | `tech.h` | `password123` | Khoa CĐHA & Xét nghiệm (`DEP-CDHA`) |
| **Nhân viên Hành chính** | `ADMIN_STAFF` | `staff.thuy` | `password123` | Hỗ trợ hành chính (`DEP-KHB`) |
| **Dược sĩ / Nhân viên** | `STAFF` | `phar.i` | `password123` | Khoa Dược & Vật tư Y tế (`DEP-DUOC`) |

***English:***
# Hospital Human Resources Management System (HRMS) with Work Process Tracking

A hospital human resources management and workflow tracking system for managing employee records, professional practice licenses, 24/7 shift scheduling, attendance tracking, shift handovers, daily tasks, leave requests, and payroll.

---

## Documentation

- **[Setup & Operation Guide (`docs/USER_GUIDE.md`)](./docs/USER_GUIDE.md)** — Instructions for configuring the environment, initializing the database, and running the system.

---

## Project Structure

| Module | Directory | Port | Description |
| :--- | :--- | :---: | :--- |
| **Backend** | [`backend/`](./backend/) | `4000` | Provides REST APIs, user authentication, role-based access control, MySQL integration, and Swagger API documentation (`/api-docs`). |
| **Frontend** | [`frontend/`](./frontend/) | `5173` | Web interface for managing hospital personnel and work processes, with Vietnamese–English bilingual support. |
| **Scripts** | [`scripts/`](./scripts/) | — | Scripts for generating sample data and running system checks. |

---

## Quick Start Guide

### 1. Install Dependencies

```bash
npm install
```

### 2. Initialize the Database & Seed Sample Data

Make sure MySQL 8.0 is running, then execute:

```bash
npm run db:migrate
npm run db:seed
```

### 3. Start the Backend (Port 4000)

```bash
npm start
```

- **Swagger API Documentation:** [http://localhost:4000/api-docs](http://localhost:4000/api-docs)
- **Health Check:** [http://localhost:4000/api/health](http://localhost:4000/api/health)

### 4. Start the Frontend (Port 5173)

```bash
# Development Mode
cd frontend && npm run dev

# Or build and run the Production Preview
cd frontend && npm run build && npm run preview
```

- **Application Interface:** [http://localhost:5173](http://localhost:5173)

### 5. Run Automated Tests

```bash
npm test
```

---

## System User Accounts

The system implements 17 RBAC roles across hospital governance, functional departments, and clinical care. Below is the complete reference list of accounts (with 1 representative account listed for Doctor and Nurse roles):

| Role / Position | Role Code | Username | Password | Department / Scope |
| :--- | :--- | :---: | :---: | :--- |
| **System Super Admin** | `SUPER_ADMIN` | `admin` | `admin123` | Full system administration (`DEP-KHTH`) |
| **Hospital Director** *(Board of Directors)* | `HOSPITAL_DIRECTOR` | `director` | `password123` | Board of Directors (`DEP-BGD`) |
| **Vice Hospital Director** *(Board of Directors)* | `VICE_DIRECTOR` | `vice.director` | `password123` | Board of Directors (`DEP-BGD`) |
| **IT Administrator** | `IT_ADMIN` | `it.admin` | `password123` | System & IAM security (`DEP-KHTH`) |
| **Head of Human Resources** | `HEAD_OF_HR` | `head.hr` | `password123` | HR & Organization Dept (`DEP-TCCB`) |
| **HR Manager** | `HR_MANAGER` | `hr.k` | `password123` | Workforce & payroll ops (`DEP-KHTH`) |
| **HR Staff** | `HR_STAFF` | `hr.staff` | `password123` | Personnel dossiers & attendance (`DEP-TCCB`) |
| **Head of General Planning** | `HEAD_OF_GENERAL_PLANNING` | `head.khth` | `password123` | General Planning Dept (`DEP-KHTH`) |
| **Head of Nursing** | `HEAD_OF_NURSING` | `head.dd` | `password123` | Nursing Affairs Dept (`DEP-DD`) |
| **Payroll Accountant** | `ACCOUNTANT` | `acc.tckt` | `password123` | Finance & Accounting Dept (`DEP-TCKT`) |
| **Department Head (ICU)** | `DEPARTMENT_HEAD` | `dr.b` | `password123` | ICU & Toxicology (`DEP-HSTC`) |
| **Department Head (Outpatient/ER)** | `DEPARTMENT_HEAD` | `head.khb` | `password123` | Outpatient & Primary ER (`DEP-KHB`) |
| **Chief Nurse** | `CHIEF_NURSE` | `nurse.hanh` | `password123` | Chief Nurse (`DEP-KHB`) |
| **Doctor** *(representative)* | `DOCTOR` | `dr.c` | `password123` | General Internal Medicine (`DEP-NOI`) |
| **Nurse** *(representative)* | `NURSE` | `rn.f` | `password123` | ICU Nursing (`DEP-HSTC`) |
| **Clinical Technician** | `TECHNICIAN` | `tech.h` | `password123` | Imaging & Lab (`DEP-CDHA`) |
| **Administrative Staff** | `ADMIN_STAFF` | `staff.thuy` | `password123` | Clinical admin support (`DEP-KHB`) |
| **Pharmacist / General Staff** | `STAFF` | `phar.i` | `password123` | Pharmacy & Medical Supplies (`DEP-DUOC`) |
