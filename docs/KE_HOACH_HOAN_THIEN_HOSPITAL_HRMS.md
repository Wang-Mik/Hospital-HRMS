# Kế hoạch hoàn thiện Hospital HRMS

## 1. Mục tiêu và phạm vi

Tài liệu này tổng hợp yêu cầu của chủ bệnh viện và các điểm cần sửa để đưa những luồng hiện có của Hospital HRMS vào chạy thử tại một khoa. Đối tượng cùng rà soát là Ban Giám đốc, HR, kế toán và người phụ trách triển khai.

Phạm vi chỉ gồm các phần đang có trong project: danh bạ/hồ sơ nhân sự, chức danh và giấy phép hành nghề, lịch trực và điều động khẩn cấp, chấm công, nghỉ phép, payroll, KPI, khen thưởng/kỷ luật, phân quyền, nhật ký, thông báo và hướng dẫn HR trong Cài đặt. Không mở rộng sang các Future Works trong report hoặc thay thế HIS/EMR.

Các quy định, tỷ lệ và quyền lợi theo luật được cấu hình theo ngày hiệu lực. Trước khi bật để tính tiền hoặc duyệt chế độ thật, HR/kế toán phải xác nhận căn cứ và giá trị áp dụng của bệnh viện. Các nội dung pháp lý về nghỉ thai sản của nam dưới đây ghi theo yêu cầu người dùng cung cấp, cần xác nhận hồ sơ và ngày áp dụng trước khi đưa vào cấu hình chính thức.

## 2. Danh sách yêu cầu và cách nghiệm thu

### 2.1 Hồ sơ nhân sự, chức danh và giấy phép hành nghề

#### 1. Bổ sung thông tin chuyên khoa trong danh bạ cán bộ

- Tách riêng các trường: chức danh công việc, học vị, học hàm, chuyên khoa/bằng cấp chuyên khoa, chức vụ và giấy phép hành nghề.
- CKI/CKII được lưu ở nhóm chuyên môn/bằng cấp chuyên khoa; không ghi nhầm thành học hàm. Học hàm gồm các danh hiệu phù hợp như PGS/GS; học vị gồm các bằng cấp như ThS/TS.
- Mỗi thông tin có nơi cấp, ngày cấp, ngày hết hạn nếu có, trạng thái xác minh và tệp minh chứng.
- Nghiệm thu: tạo/sửa hồ sơ có CKI/CKII, học vị, học hàm độc lập; danh bạ tìm/lọc được theo từng trường; lịch sử lương và lịch trực không bị mất khi đổi chức danh.

#### 3. Thêm quy trình gia hạn giấy phép hành nghề

- Trong hồ sơ giấy phép hiện có, thêm trạng thái gia hạn: chưa đến hạn, cần chuẩn bị, đã nộp, chờ xác minh, được gia hạn, bị từ chối.
- Cấu hình mốc nhắc hạn; mặc định 90/30/7 ngày để thông báo, có thể chỉnh trong Cài đặt.
- HR giao người phụ trách, ghi ngày nộp hồ sơ, đính kèm giấy tờ và ngày xác minh. Khi gia hạn được duyệt, lưu giấy phép mới; không ghi đè lịch sử giấy phép cũ.
- Nghiệm thu: hồ sơ sắp hết hạn xuất hiện trong danh sách việc cần xử lý; mỗi lần gia hạn xem lại được giấy tờ, người xác minh và thời điểm xử lý.

#### 9. Chặn xếp ca khi giấy phép sắp hết hạn

- Mặc định chặn xếp ca bắt đầu trong vòng 30 ngày trước ngày hết hạn; ngưỡng này cấu hình được. Ca có thời điểm nằm sau ngày hết hạn luôn bị chặn.
- Chỉ chấp nhận giấy phép đã xác minh, còn hiệu lực, phù hợp với chuyên khoa/phạm vi hành nghề và yêu cầu của vị trí ca. Không chỉ kiểm tra có một giấy phép bất kỳ còn hạn.
- Áp dụng kiểm tra ở cả tạo ca đơn, tạo lịch hàng loạt, sửa người trong bản nháp, duyệt lịch và điều động khẩn cấp. Backend là nơi quyết định cuối; giao diện phải hiển thị lý do chặn.
- Ngoại lệ (nếu bệnh viện cho phép) phải do vai trò được ủy quyền duyệt, có lý do, người duyệt, thời điểm và phạm vi/thời hạn ngoại lệ trong nhật ký. Không được dùng ngoại lệ để bỏ qua ca đã quá hạn.
- Nghiệm thu: kiểm tra giấy phép hợp lệ và đúng phạm vi thì cho xếp; sai phạm vi, chưa xác minh, sắp hết hạn trong ngưỡng hoặc hết hạn thì chặn ở mọi đường lưu/duyệt.

#### 10. Tách điều dưỡng và hộ lý

- Thêm nhóm chức danh hộ lý riêng trong danh mục nhân sự; giữ điều dưỡng/điều dưỡng trưởng là nhóm riêng. Không dùng nhãn “y tá” cho giao diện hiện đại.
- Cập nhật bộ lọc, hồ sơ, phân quyền, định biên tối thiểu, tiêu chí xếp ca, nhóm KPI và bảng lương để phân biệt hai nhóm.
- Có ánh xạ chuyển dữ liệu cũ và giữ nguyên mã nhân viên, lịch sử chấm công, bảng lương, phép và KPI.
- Nghiệm thu: hộ lý không được tính vào định biên điều dưỡng; bộ quy tắc lương/KPI có thể áp dụng riêng cho hai nhóm; báo cáo lịch sử vẫn hiển thị đúng dữ liệu trước chuyển đổi.

#### 19. Chuẩn hóa chức danh và hồ sơ

- Dùng chung cấu trúc dữ liệu đã mô tả ở mục 1; không nhân bản một trường “chức danh” để chứa lẫn học vị, học hàm, chuyên khoa và vị trí công việc.
- Quản lý lịch sử chức danh/khoa theo ngày bắt đầu và kết thúc hiệu lực. Lương và KPI phải lấy thông tin có hiệu lực trong kỳ tương ứng.
- Nghiệm thu: đổi khoa/chức danh không làm thay đổi hồi tố hồ sơ đã chốt; tra cứu được chức danh ở thời điểm của kỳ lương/KPI cũ.

### 2.2 Payroll, cấu hình tiền lương và đối soát

#### 2. Bảng lương dự tính, cấu hình và phụ lục HR

- Kế toán cung cấp bảng lương nguồn. Hệ thống tạo một bản tham chiếu nội bộ từ hợp đồng, công, nghỉ và quy tắc đã duyệt để tự động đối chiếu từng khoản; bản tham chiếu chỉ dùng tìm sai lệch, không phải bảng lương chính thức và không thay nguồn do kế toán cung cấp.
- Khi có sai lệch, kế toán xem/sửa khoản và ghi căn cứ. Sau khi xử lý, nhân viên xem phiếu và xác nhận hoặc yêu cầu rà soát; chỉ khi nhân viên xác nhận, HR mới tạo đợt trả lương chính thức từ số liệu kế toán đã chốt.
- Trong Cài đặt HR hiện có, cho cấu hình: lương cơ bản theo hợp đồng, phụ cấp theo chức danh, học vị/chuyên khoa, thâm niên, ca đêm, trực, OT, thưởng KPI, khấu trừ và các khoản theo luật. Mỗi quy tắc có phạm vi áp dụng, ngày hiệu lực, người tạo và người duyệt.
- Mỗi kỳ lương lưu bản chụp công thức/cấu hình đã áp dụng. Khi công thức đổi, kỳ đã duyệt không tự tính lại.
- Một nguồn tính duy nhất ở backend; giao diện chỉ gửi dữ liệu và hiển thị phép tính backend trả về. Không để công thức UI và backend lệch nhau.
- Mỗi phiếu lương có bảng giải thích: dữ liệu đầu vào, số giờ/số ca, đơn giá/hệ số, công thức, khoản cộng/trừ và kết quả.
- Phụ lục HR trong Cài đặt gồm: công thức đang hiệu lực, giải thích khoản lương, glossary, lưu ý khi import/chốt/sửa kỳ, quy trình xử lý sai lệch và người liên hệ/duyệt.
- Nghiệm thu: đổi một cấu hình có ngày hiệu lực chỉ ảnh hưởng kỳ tương lai; xem lại kỳ cũ vẫn thấy đúng công thức cũ; HR có thể giải thích một con số trên phiếu lương từ dữ liệu gốc.

#### 7. Ngăn lỗi payroll lặp lại

- Tái hiện lỗi bảng lương đã gặp bằng bộ dữ liệu và các bước thao tác cụ thể; ghi kết quả thực tế và kết quả đúng mong đợi.
- Mỗi lần tính/import có mã lô và kỳ lương; chạy/import lại cùng dữ liệu không tạo phiếu lương hoặc thanh toán trùng.
- Khóa thao tác import/sửa khi kỳ đã APPROVED/COMPLETED; trường hợp sửa sau duyệt phải đi qua luồng điều chỉnh có audit.
- Bao toàn bộ tạo phiếu lương, đánh dấu công đã quyết toán và đổi trạng thái kỳ trong giao dịch phù hợp; nếu lỗi giữa chừng phải rollback hoặc có trạng thái để tiếp tục an toàn.
- Nghiệm thu: tái hiện được case lỗi cũ; chạy lại 2 lần không nhân đôi; import có dòng sai không làm mất các dòng hợp lệ trước đó; kỳ đã khóa từ chối ghi đè và giải thích lý do.

#### 13. Lưu phiên bản quy tắc theo kỳ

- Mỗi Payroll Run lưu `rule_set_version`/bản chụp cấu hình, thời điểm tạo, người chạy và mốc chốt dữ liệu công.
- Mỗi KPI kỳ cũng lưu phiên bản tiêu chí/trọng số đã sử dụng.
- Chỉnh sửa quy tắc tạo phiên bản mới và ngày hiệu lực; không sửa ngược phiên bản đã được kỳ đã duyệt tham chiếu.
- Nghiệm thu: mở lại một kỳ cũ sau khi thay đổi cấu hình vẫn tính/hiển thị theo phiên bản cũ; kỳ mới sử dụng phiên bản mới.

#### 14. Đối soát trước khi duyệt bảng lương

- Màn hình kiểm tra từng nhân viên: lịch, công đã xác nhận, OT đã duyệt/chưa duyệt, nghỉ, mức lương, khoản phụ cấp, khấu trừ và thực nhận.
- Hiển thị chênh lệch so với kỳ trước và cảnh báo: thiếu mức lương, thiếu giờ vào/ra, khoản âm/bất thường, chưa duyệt OT, nhân viên đang nghỉ/không hoạt động nhưng có lương.
- Cho xuất bảng dự tính và bảng chênh lệch để kế toán kiểm tra; sau khi duyệt lưu người duyệt và thời điểm.
- Nghiệm thu: tổng chi phí và thực nhận khớp với phép cộng chi tiết; không thể duyệt khi còn lỗi chặn; cảnh báo có thể được xử lý hoặc xác nhận có lý do.

#### 20. Chạy thử, đối soát và khôi phục

- Chọn một khoa và chạy song song ít nhất một kỳ với quy trình lương hiện tại; hệ thống chưa là nguồn chi trả chính trong kỳ thử.
- Đối chiếu theo nhân viên và toàn khoa: giờ công, ca đêm, OT, nghỉ, phụ cấp, khấu trừ, gross/net và tổng chi.
- Lưu bảng sai lệch, người xác nhận, cách xử lý và phiên bản quy tắc; chỉ kết thúc pilot khi sai lệch đã được giải thích/duyệt.
- Diễn tập backup/restore trên bản sao; ghi rõ ai thực hiện và xác nhận dữ liệu khôi phục có thể đọc/đối soát.
- Nghiệm thu: import nhầm có thể phục hồi dữ liệu trước đó; có báo cáo so sánh hệ thống với bảng tính hiện hành và biên bản chấp nhận của HR/kế toán.

### 2.3 Lịch trực, điều động khẩn cấp và chấm công

#### 11. Đưa điều động khẩn cấp vào màn hình ca trực

- Gỡ banner/thẻ điều động khẩn cấp khỏi vùng dashboard HR; chỉ hiển thị tại màn hình ca trực/điều phối cho các vai trò được phân quyền.
- Tại phiên điều động lưu người khởi tạo, lý do, thời điểm gọi/nhận/từ chối, người thay thế, khoa cho đi/khoa nhận, thời lượng và ca phát sinh.
- Khi nhận điều động, cập nhật lịch và dữ liệu công/payroll liên quan theo cùng mã phiên; tránh vừa tạo ca khẩn cấp vừa tạo công trùng.
- Nghiệm thu: HR dashboard không còn vùng điều phối; người trực có thể tạo/theo dõi phiên; lịch, công và khoản phụ cấp liên quan truy ngược được từ phiên.

#### 22. Ghi nhận điều động tại ca trực

- Đây là tiêu chí chi tiết của mục 11: lý do, người điều động, người được gọi, phản hồi, thời lượng, ca/khoa ảnh hưởng và người xác nhận công.
- Nghiệm thu: có nhật ký timeline đầy đủ; từ chối/không phản hồi có trạng thái và người xử lý tiếp; phiên đã kết thúc không còn khóa nhân sự hoặc ảnh hưởng lịch tương lai.

#### 15. Kiểm tra phạm vi hành nghề khi xếp ca

- Dùng cùng quy tắc kiểm tra ở mục 9 cho lịch thường và điều động; cấu hình yêu cầu theo nhóm vị trí/ca/khoa.
- Nghiệm thu: không thể lách kiểm tra bằng cách sửa lịch nháp, import CSV, batch scheduling hoặc gọi API trực tiếp.

#### 16. Tìm người thay ca khi duyệt nghỉ

- Ở bước HR xác nhận nghỉ, hiện ca bị ảnh hưởng, vai trò/chuyên môn còn thiếu, số người còn lại và danh sách nhân sự thay thế đủ điều kiện.
- Chỉ gợi ý người không trùng ca, không nghỉ, đủ thời gian nghỉ hồi phục và đủ giấy phép/phạm vi; người quản lý xác nhận thay đổi.
- Sau khi duyệt, cập nhật lịch dự thảo/ca liên quan, thông báo người được thay và giữ lịch sử ai đổi người.
- Nghiệm thu: không duyệt hoàn tất một đơn nghỉ làm thiếu định biên bắt buộc nếu chưa có phương án thay hoặc ngoại lệ được duyệt; lịch mới được dùng làm nguồn cho chấm công/payroll.

#### 28. Tích hợp chấm công trong luồng hiện có

- Theo thông tin chủ dự án, API/thiết kế tích hợp thiết bị đã có; hiện chưa có máy vật lý để kiểm thử. Giữ adapter và mapping thiết bị–nhân viên sẵn sàng, rồi xác minh protocol/format với model thật khi có máy; trong thời gian pilot chỉ dùng dữ liệu mô phỏng hoặc file xuất nếu cần, không tuyên bố đã kiểm thử kết nối phần cứng.
- Có xem trước import, phát hiện nhân viên không tồn tại, bản ghi trùng, thiếu chiều vào/ra, sai múi giờ và thời gian ngoài kỳ.
- Lưu định danh bản ghi nguồn để import lại không nhân đôi; bản ghi nhập vào phải được đối soát với lịch rồi mới xác nhận công.
- Nghiệm thu: cùng event/file nguồn gửi hai lần không nhân đôi công; dòng lỗi được báo cụ thể; có thể truy bản ghi từ thiết bị đến attendance và payslip.

### 2.4 Nghỉ phép và chế độ

#### 4. Chế độ nghỉ của lao động nam khi vợ sinh

- Có loại nghỉ riêng `PATERNITY`/nghỉ chế độ cha; không dùng chung `MATERNITY` của lao động nữ.
- Cấu hình số ngày theo trường hợp: thông thường 5 ngày làm việc; 7 ngày nếu vợ sinh mổ hoặc con dưới 32 tuần; sinh đôi 10 ngày; sinh đôi phải mổ 14 ngày; mốc nghỉ bắt đầu trong 60 ngày từ ngày sinh. Thêm quy tắc trường hợp sinh con thứ hai hiệu lực từ 01/07/2026 theo thông tin người dùng cung cấp, chờ HR xác nhận điều kiện/hồ sơ và ngày áp dụng trước khi kích hoạt.
- Đơn yêu cầu nhập ngày sinh, hình thức sinh/số con nếu liên quan, chứng từ và thông tin điều kiện BHXH cần xác minh; chỉ HR được xác nhận hồ sơ chế độ.
- Nghiệm thu: lựa chọn đúng trường hợp ra số ngày theo cấu hình; không trừ phép năm; lịch trực được chặn theo ngày nghỉ đã duyệt; dữ liệu payroll phân biệt khoản bệnh viện trả và phần chế độ BHXH.

#### 6. Tích lũy phép và đồng bộ nghỉ–lịch–payroll

- Tính số phép được cấp theo hợp đồng, ngày bắt đầu làm việc và thâm niên; mỗi dòng số dư có năm/kỳ tích lũy, đã dùng, đang giữ chỗ, còn lại và ngày hết hạn/chuyển tiếp nếu áp dụng.
- Phân biệt `ANNUAL` hưởng lương, nghỉ không lương, nghỉ ốm/chế độ BHXH, nghỉ thai sản nữ, nghỉ chế độ cha và nghỉ khác; cấu hình loại nào trừ phép năm và cách ảnh hưởng payroll.
- Khi gửi đơn, giữ chỗ số phép; khi duyệt chính thức mới chốt trừ; khi từ chối/hủy thì hoàn lại đúng số ngày. Bảo vệ chống hai đơn đồng thời cùng dùng một số dư.
- Tính ngày làm việc/ngày nghỉ, nửa ngày và kỳ nghỉ qua nhiều năm nhất quán; không suy ra số ngày bằng chênh lệch ngày lịch nếu loại nghỉ tính ngày làm việc.
- Nghiệm thu: balance trước/sau đơn có thể giải thích; nghỉ BHXH không trừ phép năm theo cấu hình; nghỉ đã duyệt chặn ca và được ánh xạ đúng sang bảng công/payroll.

#### 21. Quy tắc áp dụng từng loại nghỉ

- Mỗi loại nghỉ có cấu hình: cần hồ sơ gì, ai duyệt, cách tính ngày, có lương/không lương, có trừ balance nào, có chặn lịch không, trường dữ liệu nào chuyển payroll và cách hủy/sửa.
- Nghiệm thu: HR xem được bảng quy tắc trong Cài đặt; một loại nghỉ không thể đồng thời trừ phép năm và ghi nhận chế độ BHXH nếu cấu hình không cho phép.

### 2.5 KPI, vinh danh/phê bình và quyền người dùng

#### 5. Cấu hình KPI ngày/tuần/tháng

- Cấu hình tiêu chí, cách đo, nguồn dữ liệu, trọng số, ngưỡng, vai trò/khoa áp dụng, chu kỳ và ngày hiệu lực.
- Kỳ chấm và chốt điểm là tháng. Nhân viên được xem dữ liệu tiến độ theo ngày hoặc tuần; đây là các lát cắt xem của cùng dữ liệu, không phải kỳ KPI độc lập và không cộng lặp khi chốt tháng.
- Auto-compute tạo bản nháp, không tự `APPROVED`; người đánh giá xem chứng cứ và duyệt theo phân quyền.
- Không có dữ liệu phải hiển thị “thiếu dữ liệu/không áp dụng”, không mặc định thành 100 hoặc các điểm mẫu.
- Nghiệm thu: đổi trọng số có hiệu lực từ kỳ đã chọn; bản KPI cũ không đổi; người dùng xem được tiêu chí, số liệu gốc, điểm và trạng thái duyệt.

#### 8 & 18. Vinh danh và phê bình theo tháng/năm

- Dùng chức năng khen thưởng/kỷ luật hiện có; bổ sung loại danh hiệu bác sĩ xuất sắc tháng/năm và quy trình đề cử–xét–duyệt–ghi nhận.
- Mỗi hồ sơ có tiêu chí/căn cứ, người đề cử, người xét, người duyệt, thời điểm và phản hồi của nhân viên. Phê bình lưu riêng, có chứng cứ và quyền giải trình; không công khai bảng xếp hạng tiêu cực.
- Tiền thưởng không tự sinh từ danh hiệu; chỉ chuyển sang payroll nếu có khoản thưởng được cấu hình và duyệt.
- Nghiệm thu: tra lịch sử theo nhân viên/kỳ; danh hiệu không đổi trực tiếp điểm KPI hoặc tiền lương nếu không có cấu hình/phê duyệt tương ứng.

#### 17. Giải trình và khiếu nại KPI

- Nhân viên được xem KPI cá nhân sau khi gửi đánh giá; có chức năng gửi giải trình/khiếu nại gắn với tiêu chí và chứng cứ.
- Người đánh giá/HR có trạng thái tiếp nhận, yêu cầu bổ sung, chấp nhận/từ chối kèm lý do; lưu cả điểm cũ và điểm sau xử lý.
- Phê bình phải có hồ sơ và người duyệt; không tự trừ tiền hoặc tự kết luận lỗi cá nhân chỉ dựa trên KPI.
- Nghiệm thu: không sửa mất kết quả trước; nhân viên xem trạng thái và kết luận; chỉ KPI đã duyệt cuối mới được dùng cho chính sách thu nhập nếu bệnh viện bật quy tắc đó.

### 2.6 Phân quyền, nhật ký và hướng dẫn HR

#### 12. Nhật ký thay đổi và kiểm soát người duyệt

- Ghi actor, thời gian, hành động, bản ghi bị ảnh hưởng, giá trị cũ/mới, lý do và mã kỳ/lô liên quan cho thay đổi công, lương, KPI, nghỉ, hồ sơ/giấy phép và cấu hình.
- Thay đổi quy tắc lương/KPI cần quy trình người tạo–người duyệt; người tạo không tự duyệt thay đổi của mình.
- Chặn quyền theo API: nhân viên chỉ xem dữ liệu cá nhân; trưởng khoa theo phạm vi khoa; HR theo phạm vi nghiệp vụ; kế toán theo payroll; IT quản trị tài khoản nhưng không mặc định được xem nội dung lương.
- Nghiệm thu: tra được lịch sử theo nhân viên/kỳ; không thể sửa/xóa log qua giao diện nghiệp vụ; các vai trò thử nghiệm trả đúng 403/cho phép đúng phạm vi.

#### Phụ lục HR trong Cài đặt

- Có mục hướng dẫn ngay trong phần Cài đặt hiện hữu, gồm: các bước khóa công/lương/KPI, cách import, cách xử lý ngoại lệ, cách sửa kỳ đã duyệt, trách nhiệm người tạo/duyệt và đầu mối hỗ trợ.
- Glossary giải thích thuật ngữ hệ thống như kỳ lương, cutoff, OT chờ duyệt, phép giữ chỗ, chế độ BHXH, phiên bản quy tắc, bản nháp KPI, scope hành nghề.
- Appendix liệt kê công thức/quy tắc đang có hiệu lực và phiên bản; chỉ người được phân quyền chỉnh nội dung cấu hình.
- Nghiệm thu: HR có thể tìm hướng dẫn theo màn hình và tra công thức có hiệu lực mà không cần đọc code.

## 3. Thứ tự triển khai trong phạm vi hiện tại

1. **Nền tảng quy tắc và kiểm soát:** thống nhất cấu hình có ngày hiệu lực, người duyệt, version/snapshot và audit.
2. **Payroll:** một nguồn tính, preview/official, đối soát, idempotency, khóa kỳ và hồi quy lỗi đã gặp.
3. **Giấy phép và lịch trực:** chặn theo hiệu lực/phạm vi ở mọi đường tạo/duyệt lịch; chuyển điều động khẩn cấp về màn hình ca.
4. **Chấm công và nghỉ:** import máy có đối soát; thống nhất leave types; tính balance; kiểm tra người thay trước duyệt.
5. **KPI và ghi nhận:** cấu hình chu kỳ/tiêu chí; chuyển auto-compute sang draft; triển khai giải trình và quy trình khen thưởng/kỷ luật.
6. **Hồ sơ và hướng dẫn:** phân loại học vị/học hàm/chuyên khoa, role hộ lý; hoàn thiện phụ lục HR/glossary.
7. **Pilot một khoa:** chạy song song tối thiểu một kỳ công/lương, lập biên bản sai lệch và chỉ chuyển bước khi HR/kế toán/trưởng khoa xác nhận.

## 4. Điều kiện hoàn thành pilot

- Không có công thức lương/KPI bị tính riêng ở frontend và backend.
- Payroll tái chạy/import không tạo phiếu hoặc khoản trả trùng; kỳ đã duyệt không bị ghi đè; sai lệch có thể truy nguyên đến dữ liệu nguồn và phiên bản quy tắc.
- Lịch không nhận nhân sự nghỉ trùng, không đủ điều kiện giấy phép/phạm vi, hoặc không đáp ứng định biên bắt buộc; ngoại lệ có người duyệt và audit.
- Số dư nghỉ, lịch trực, công và payroll nhất quán sau duyệt/hủy/sửa đơn.
- KPI tự tính là bản nháp, không mặc định điểm khi thiếu dữ liệu, có giải trình và không tự động trừ lương.
- Điều dưỡng/hộ lý tách đúng trong hồ sơ, định biên và cấu hình lương.
- HR/kế toán xác nhận đối soát một kỳ song song; backup đã được restore thử trên môi trường kiểm tra.

## 5. Giả định và tài liệu tham chiếu

- Ngưỡng chặn ca sắp hết hạn mặc định 30 ngày, có thể chỉnh trong Cài đặt; thông báo gia hạn ở mốc 90/30/7 ngày, có thể chỉnh.
- Máy chấm công chưa có model/protocol trong thông tin hiện tại; pilot bắt đầu bằng import file CSV/XLSX chống trùng. Kết nối trực tiếp dùng adapter theo thiết bị sau khi nhận được thông số.
- Payroll cấu hình được cả khoản nội bộ lẫn khoản theo luật; HR/kế toán xác minh tỷ lệ, điều kiện và ngày hiệu lực trước khi áp dụng thật.
- Các ngày nghỉ của lao động nam được ghi theo thông tin người dùng cung cấp; HR xác nhận văn bản và điều kiện áp dụng trước khi phát hành cấu hình.
- Report capstone được dùng làm căn cứ về module hiện có và danh sách Future Works; các Future Works bị loại khỏi kế hoạch này. Report là tài liệu thiết kế/kiểm thử dự án, không thay cho biên bản nghiệm thu nghiệp vụ của bệnh viện.
- Tham chiếu code chính: `backend/src/services/payrollService.js`, `backend/src/services/kpiService.js`, `backend/src/services/leaveService.js`, `backend/src/controllers/leaveController.js`, `backend/src/validations/leaveValidation.js`, `backend/src/services/shiftService.js`, `backend/schema.sql`, `frontend/src/pages/PayrollManagement.tsx`, `frontend/src/pages/TimeOffLeaves.tsx`, `frontend/src/pages/StaffDirectory.tsx`.
- Report nguồn: `HK261_028_DATN_2252364_2252486 (7).pdf` (bản người dùng cung cấp; mục phạm vi triển khai và Future Works).

## 6. Trạng thái cập nhật theo code, CSV và log vận hành

### Đã triển khai trên branch `codex/hrms-plan-implementation`

- **Danh bạ học vị:** dropdown có sẵn CKI, CKII, Tiến sĩ, Thạc sĩ, Đại học, Cao đẳng và Khác, kể cả khi chưa có hồ sơ tương ứng. Schema hiện có `Academic_Degrees.degree_level`; `highest_degree_level` được suy ra từ bảng này nên chưa cần thêm cột trùng trong `Employees`. Lọc được hồ sơ nào phụ thuộc dữ liệu bằng cấp thực tế của hồ sơ đó. Commit `3251d80`.
- **Đối soát payroll:** giao diện nhập CSV kế toán theo kỳ, hệ thống tạo bản tham chiếu nội bộ để so từng khoản, báo thiếu nhân viên/chênh lệch, cho kế toán sửa khoản và ghi căn cứ, sau đó chuyển nhân viên xác nhận; HR mới tạo đợt chính thức. Đã bỏ lựa chọn khởi tạo đợt tự tính payroll/KPI khỏi giao diện. CSV parser hiện nhận dấu phẩy, chấm phẩy và tab. Commit `f0a2aab`.
- **Build frontend:** lỗi TypeScript liên quan `rule_version_id` và `job_category_allowance` đã sửa. `npm run build` chạy thành công tại local sau các thay đổi payroll và bộ lọc học vị. Vercel đã báo `success` cho commit `f0a2aab`; trạng thái deploy của các commit mới hơn chưa xác minh.
- **Kết nối TiDB:** backend hỗ trợ `DB_SSL_CA`, TLS tối thiểu 1.2 và mặc định xác minh chứng chỉ server; cấu hình ví dụ ở `backend/.env.example`. Commit `4908dd5`. Chưa xác nhận kết nối thực tế đến cluster TiDB; biến `DB_PASSWORD` phải là mật khẩu thật và backend phải được khởi động lại để nạp `.env` mới.

### Đã quan sát nhưng chưa xử lý xong

- Người dùng cung cấp bản CSV `Monthly_KPIs` có 100 dòng: 1 dòng 2026-09, 17 dòng 2026-10, 41 dòng 2026-11 và 41 dòng 2026-12; tất cả `APPROVED`, không trùng cặp nhân viên/tháng. Có dòng `EMP-DOC-001`, kỳ `2026-12`, điểm 100, `GRADE_A`.
- CSV không có các cột `rule_version_id`, `approved_by`, `approved_at`. Cần quyết định cách bảo toàn/đánh dấu dữ liệu lịch sử khi chuyển DB; không nhập thẳng các dòng APPROVED để làm dữ liệu thử.
- Hồ sơ `EMP-DOC-001` trên giao diện lại báo chưa có KPI tháng. Điều này chưa chứng minh lỗi query: cần xác nhận backend đang đọc đúng TiDB và CSV đã được nhập vào đúng database/branch. `.env` chỉ đổi nơi backend kết nối, không tự chuyển dữ liệu từ MySQL local sang TiDB.
- Log backend trước đó kết nối `127.0.0.1:3307` và cho thấy lỗi schema riêng: `Emergency_Contacts.priority` chưa tồn tại trong DB (`ER_BAD_FIELD_ERROR`). Cần đối chiếu migration/schema trước pilot. Một request `/api/licenses` cũng trả 403 theo quyền tài khoản trong log; cần kiểm tra ma trận quyền nếu màn hình tương ứng phải dùng được với vai trò đó.
- Người dùng đã chạy incremental migration thành công trên MySQL local trước đây. Chưa có bằng chứng migration được chạy trên TiDB; hai database là hai đích độc lập.

### Bước kiểm tra tiếp theo trước khi ghi KPI vào TiDB

1. Đặt `DB_HOST`, `DB_PORT=4000`, `DB_USER`, mật khẩu thật, `DB_NAME=hrm_db`, `DB_SSL=true`, đường dẫn CA và `DB_SSL_REJECT_UNAUTHORIZED=true` trong `backend/.env`; restart backend. Xác nhận log ghi đúng host TiDB, không còn `127.0.0.1:3307`.
2. Trong TiDB SQL Editor chạy truy vấn chỉ đọc để xác nhận đích và dữ liệu:

   ```sql
   SELECT DATABASE();

   SELECT staff_id, kpi_month, status, total_kpi_score
   FROM Monthly_KPIs
   WHERE staff_id = 'EMP-DOC-001' AND kpi_month = '2026-12';
   ```

3. Nếu dòng không có, xác nhận CSV có phải nguồn cần chuyển sang TiDB không và xử lý việc thiếu snapshot/người duyệt trước khi import. Nếu dòng có nhưng hồ sơ vẫn trống, kiểm tra phản hồi `GET /api/employees/EMP-DOC-001/dossier` và cấu hình API base URL của frontend.
4. Chỉ tạo KPI thử ở trạng thái nháp trên tháng/nhân viên đã chốt; tránh chạy auto-compute vào kỳ đã duyệt. Chưa có KPI nào được chèn/thay đổi bởi Codex trong đợt trao đổi này.
5. Chạy migration incremental lên TiDB chỉ sau khi xác nhận đúng cluster/database và có backup; không coi migration local là migration TiDB.
