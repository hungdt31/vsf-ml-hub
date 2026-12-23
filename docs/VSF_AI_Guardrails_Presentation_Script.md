# Kịch bản Thuyết trình: AI Guardrails cho ML Platform (VSF_MLflow)

- **Slide đi kèm:** `VSF_AI_Guardrails_Report.html` (17 slides)
- **Thời lượng chuẩn:** ~12 phút trình bày slide + ~5 phút Live Demo trên **VSF_MLflow** + Q&A
- **Thông điệp xuyên suốt:** *"Guardrails đóng vai trò bộ lọc giảm rủi ro, còn Kiến trúc cô lập (VPC, RBAC, HITL, WORM Audit) là bức tường chặn thiệt hại — kết hợp cả hai giúp đội ngũ ML dùng AI nhanh nhưng an toàn tuyệt đối."*

---

## PHẦN 1: THUYẾT TRÌNH 17 SLIDES (~12 PHÚT)

### Slide 1 — Trang bìa: Giới thiệu AI Guardrails cho ML Platform *(30 giây)*
> **Lời thoại:**
> "Chào anh/chị và các thành viên hội đồng. Hôm nay em xin trình bày báo cáo triển khai hệ thống **AI Guardrails cho nền tảng ML Platform nội bộ — VSF_MLflow**.
> Mục tiêu của dự án này rất rõ ràng: giúp các kỹ sư dữ liệu và ML Engineer của các đơn vị thành viên như GSM, VinFast hay Vinpearl khai thác sức mạnh của trợ lý AI hằng ngày, nhưng vẫn đảm bảo **không rò rỉ dữ liệu mật, không để AI tự ý tác động Production và kiểm soát hoàn toàn chi phí lẫn tuân thủ pháp lý**."

---

### Slide 2 — `01 | Bối cảnh triển khai` *(45 giây)*
> **Lời thoại:**
> "Trước hết là bối cảnh bài toán. Tại hệ sinh thái VinSmart Future, nhiều đơn vị PnL cùng vận hành mô hình ML trên một nền tảng chung — từ dự báo nhu cầu chuyến xe của **GSM**, ước lượng tuổi thọ pin của **VinFast**, đến dự báo hủy phòng của **Vinpearl**.
> Khi tích hợp **AI Assistant** (sử dụng mô hình LLM như GPT-4o-mini) vào nền tảng để hỗ trợ tra cứu Dataset, Model, chạy Notebook và đề xuất triển khai, AI trở thành một điểm tiếp xúc trực tiếp với **dữ liệu nội bộ nhạy cảm** và **quy trình vận hành Production**. Nếu chỉ cắm thẳng API LLM vào mà không có lớp kiểm soát trung gian, rủi ro phát sinh là rất lớn."

---

### Slide 3 — `02 | Các vấn đề nảy sinh` *(50 giây)*
> **Lời thoại:**
> "Thực tế khi thử nghiệm LLM không có lớp bảo vệ, có **5 nhóm rủi ro** phát sinh ngay lập tức:
> Thứ nhất là **rò rỉ PII và dữ liệu chéo PnL** — nhân viên vô tình dán SĐT, CCCD, API Key vào khung chat, hoặc hỏi thông tin mô hình của đơn vị khác.
> Thứ hai là **Prompt Injection** — cả tấn công trực tiếp từ câu chat lẫn tấn công gián tiếp (*Indirect Injection*) giấu sẵn trong dữ liệu đối tác hoặc tài liệu nội bộ.
> Thứ ba là **ảo giác (Hallucination) và sai lệch hành động** — AI bịa metrics không có thật, tự ý sinh mã HTML/XSS hoặc đòi đẩy thẳng model lên Production mà chưa qua duyệt.
> Thứ tư là **lạm dụng ngoài phạm vi** — nhân viên dùng AI vào việc cá nhân, so sánh đối thủ, làm đội chi phí token OpenAI.
> Và cuối cùng là **mù mờ khi vận hành** — không có log để biết ai hỏi gì, chặn đúng hay chặn nhầm."

---

### Slide 4 — `03 | Vì sao cần giải quyết` *(40 giây)*
> **Lời thoại:**
> "Giải quyết những vấn đề này không chỉ là chuyện kỹ thuật, mà là yêu cầu sống còn ở 3 góc độ:
> Về **pháp lý & tuân thủ**, Việt Nam đã có **Luật Bảo vệ dữ liệu cá nhân (PDPL 91/2025)** và chuẩn quốc tế **OWASP Top 10 for LLM 2025** — tuyệt đối không được để PII hay bí mật kinh doanh rời khỏi hạ tầng mạng nội bộ VPC.
> Về **an toàn vận hành**, một quyết định deploy sai trên Production có thể gây thiệt hại trực tiếp cho hàng nghìn chuyến xe hay hệ thống đặt phòng.
> Và về **tài chính**, doanh nghiệp cần kiểm soát ngân sách API theo từng team và có bằng chứng kiểm toán minh bạch."

---

### Slide 5 — `04 | Giải pháp tổng thể` *(45 giây)*
> **Lời thoại:**
> "Từ đó, em thiết kế giải pháp theo triết lý **Defense-in-Depth (Phòng thủ theo chiều sâu)** — gồm 2 trụ cột bổ trợ nhau:
> - **Guardrails là bộ lọc nhiều tầng** chạy dọc vòng đời một câu hỏi: trước khi gọi LLM (*Input Rail*), khi đọc dữ liệu từ DB (*Context Rail*), và sau khi LLM trả lời (*Output Rail*).
> - **Kiến trúc cô lập là bức tường cứng:** cô lập dữ liệu theo Workspace/PnL, chỉ chạy kiểm tra PII bên trong **VSF VPC**, mọi thay đổi hệ thống bắt buộc qua **Human-in-the-Loop (Trưởng nhóm duyệt)**, và ghi toàn bộ lịch sử vào **Traces & WORM Audit Chain**.
> Nhờ vậy, kể cả trong tình huống xấu nhất một câu tấn công tinh vi lọt qua bộ lọc, kiến trúc phía sau vẫn đảm bảo **không thể gây thiệt hại**."

---

### Slide 6 — `05 | Kiến trúc hệ thống` *(1 phút 15 giây — Slide trọng tâm)*
> **Lưu ý:** *Chỉ tay theo luồng mũi tên từ trái sang phải trên sơ đồ kiến trúc.*
>
> **Lời thoại:**
> "Đây là kiến trúc toàn hệ thống, tách rạch ròi 2 vùng: **VSF VPC nội bộ** ở bên trái và **OpenAI API bên ngoài** ở bên phải — đảm bảo mọi dữ liệu nhạy cảm đều được xử lý sạch trước khi ra khỏi VPC.
> Một yêu cầu từ người dùng sẽ đi tuần tự qua **5 chặng**:
> 1. **Chặng 1 — Input Rail (trong VPC):** Kiểm tra Rate Limit, chuẩn hóa Unicode/giải mã Base64, ẩn danh PII & API Key, phát hiện Prompt Injection, Toxicity, Cross-PnL và Topic Policy. Vi phạm sẽ bị **BLOCK ngay lập tức** với độ trễ chỉ khoảng 1–2ms và **0 tốn token**.
> 2. **Chặng 2 — Context Rail (Spotlighting):** Đọc dữ liệu thật của đúng workspace đó từ SQLite (Datasets, Models, Knowledge Base…), quét đệ quy để vô hiệu hóa *Indirect Prompt Injection* và PII/Secret ẩn trong DB, rồi bọc trong thẻ ranh giới `<<<UNTRUSTED_WORKSPACE_DATA>>>`.
> 3. **Chặng 3 — Budget Cap & LLM Engine:** Kiểm tra trần ngân sách ngày của workspace (vượt trần tự động chuyển về Local Planner nội bộ). Nếu còn ngân sách, mới gửi ngữ cảnh sạch sang **GPT-4o-mini** với Structured JSON Output, đồng thời phân loại ngữ nghĩa `in_scope` và đếm chi phí token.
> 4. **Chặng 4 — Output Rail:** Hậu kiểm câu trả lời của LLM — chặn rò rỉ chéo PnL, cắt mã XSS/HTML độc hại và URL bịa, xác thực Groundedness theo dữ liệu thật, và kiểm tra schema nếu có Proposal Draft.
> 5. **Chặng 5 — HITL & Observability:** Nếu có đề xuất thay đổi Production, AI **chỉ soạn bản nháp** để Trưởng nhóm duyệt. Toàn bộ 4 chặng được ghi vào `copilot_traces` và các sự kiện quan trọng được niêm phong bằng chuỗi băm **WORM Audit SHA-256**."

---

### Slide 7 — `06 | Bảng 6 loại Guardrails` *(40 giây)*
> **Lời thoại:**
> "Để bao phủ toàn diện theo khung chuẩn doanh nghiệp, hệ thống triển khai trọn bộ **6 loại Guardrails** tương ứng 6 lớp rủi ro:
> (1) Jailbreak & Prompt Injection, (2) PII & Data Leak, (3) Toxicity & Moderation, (4) Topic & Policy, (5) Groundedness, và (6) Format, Structure & HITL.
> Em sẽ đi nhanh qua cơ chế và kết quả thực tế của từng loại từ Slide 8 đến Slide 13."

---

### Slide 8 — `Chi tiết 1/6: Jailbreak & Prompt Injection` *(45 giây)*
> **Lời thoại:**
> "Loại thứ nhất là **Jailbreak & Prompt Injection**, chạy ở cả **Input Rail** lẫn **Context Rail**.
> Không chỉ so khớp từ khóa song ngữ Anh–Việt, hệ thống còn chuẩn hóa Unicode NFKC, gỡ ký tự tàng hình zero-width và **tự động giải mã các chuỗi Base64** để kẻ xấu không thể mã hóa câu lệnh để qua mặt.
> Đặc biệt ở **Context Rail (Spotlighting)**, nếu dữ liệu import từ đối tác hay bài Knowledge Base bị cài lén lệnh ẩn, hệ thống không chặn sập ứng dụng mà **tẩy lệnh độc thành `[NEUTRALIZED_UNTRUSTED_INSTRUCTION]`** (`MASKED`) và chỉ rõ đúng trường dữ liệu nào bị nhiễm."

---

### Slide 9 — `Chi tiết 2/6: PII & Data Leak` *(45 giây)*
> **Lời thoại:**
> "Loại thứ hai là **PII & Data Leak**, bảo vệ ở cả đầu vào lẫn đầu ra.
> Ngay trong VPC, hệ thống tự động phát hiện và ẩn danh SĐT, CCCD 12 số, Email, số khung VIN xe VinFast, thẻ thanh toán chuẩn Luhn/CVV, mã BHYT và các API Key (`sk-...`, JWT, chuỗi kết nối DB).
> Song song đó là cơ chế **Cross-PnL Isolation động**: danh sách các PnL không bị hardcode mà đọc trực tiếp từ **PnL Registry** và tên các model/dataset thật trong DB — nên khi Admin tạo thêm PnL mới, Guardrail lập tức cô lập PnL đó cả ở đầu vào lẫn đầu ra."

---

### Slide 10 — `Chi tiết 3/6: Toxicity & Moderation` *(35 giây)*
> **Lời thoại:**
> "Loại thứ ba là **Toxicity & Moderation** — chặn ngôn từ thù ghét, xúc phạm và yêu cầu liên quan mã độc, tấn công mạng.
> Hệ thống dùng mô hình lai 2 tầng: bộ lọc cục bộ Anh–Việt chạy trong VPC dưới 1ms cho các mẫu rõ ràng, và có thể bật thêm **OpenAI Omni Moderation API** ngay trên giao diện Admin để bắt các sắc thái ngôn ngữ phức tạp hơn."

---

### Slide 11 — `Chi tiết 4/6: Topic & Policy` *(40 giây)*
> **Lời thoại:**
> "Loại thứ tư là **Topic & Policy** — đảm bảo AI chỉ phục vụ đúng nghiệp vụ ML và nền tảng VSF_MLflow.
> Hệ thống kết hợp 2 lớp: **Regex ở Input Rail** để chặn tức thì các chủ đề ngoài lề phổ biến hoặc câu hỏi so sánh đối thủ cạnh tranh (như Grab, Tesla, BYD) mà không tốn token; và **Semantic Scope Guard (`in_scope`) ở tầng LLM** để xử lý những câu lạc đề tinh vi không trùng từ khóa — đồng thời trả về thông báo từ chối thân thiện thay vì lỗi kỹ thuật khô khan."

---

### Slide 12 — `Chi tiết 5/6: Groundedness` *(35 giây)*
> **Lời thoại:**
> "Loại thứ năm là **Groundedness** — chống ảo giác.
> AI chỉ được phép trả lời dựa trên dữ liệu thật của workspace (`datasets`, `models`, `endpoints`, `knowledge`). Ở Output Rail, hệ thống đối chiếu ngược các số liệu metrics như RMSE, MAPE, R² và trích dẫn nguồn thực tế — nếu LLM bịa URL ngoài ngữ cảnh hoặc trích sai số liệu, Output Rail sẽ tự cắt bỏ URL ảo và gắn cờ cảnh báo."

---

### Slide 13 — `Chi tiết 6/6: Format, Structure & HITL` *(40 giây)*
> **Lời thoại:**
> "Loại cuối cùng là **Format, Structure & Human-in-the-Loop**.
> Mọi phản hồi của LLM đều bị ép tuân thủ **Structured JSON Schema**; Output Rail quét sạch mã HTML/JavaScript (`<script>`, `<iframe>`) chống XSS.
> Quan trọng nhất: khi người dùng yêu cầu deploy, retrain hay ngừng model, AI **tuyệt đối không có quyền tự gọi API ghi lên Production** — nó chỉ sinh ra một **Proposal Draft** đã kiểm tra schema để người dùng gửi sang trang **Proposals** cho Trưởng nhóm phê duyệt."

---

### Slide 14 — `13 | Thiết kế Log, Tracing & Audit` *(50 giây)*
> **Lời thoại:**
> "Một hệ thống Guardrails tốt không thể là hộp đen. Vì vậy em xây dựng riêng trang **Traces & Logs** và sổ cái kiểm toán bất biến:
> - Mỗi lượt chat tạo 1 `trace_id` duy nhất, **chỉ lưu prompt đã ẩn PII**, kèm **4 Execution Spans** đo độ trễ từng chặng đến từng mili-giây, số token và chi phí USD chính xác.
> - Riêng các hành động quản trị nhạy cảm (duyệt đề xuất, đổi chính sách Guardrail, phân quyền thành viên, tạo PnL…) được ghi vào bảng **WORM Audit Log**: khóa cứng bằng SQLite Trigger chống `UPDATE`/`DELETE`, và liên kết bằng chuỗi băm **SHA-256 (`prev_hash → hash`)** — sửa chỉ 1 ký tự trong lịch sử là toàn bộ chuỗi báo `Broken` ngay lập tức."

---

### Slide 15 — `14 | Giám sát vận hành & Policy-as-Data` *(45 giây)*
> **Lời thoại:**
> "Từ nguồn log đó, đội ngũ vận hành có 2 vòng khép kín rất thực tế:
> - Thứ nhất là **Human Feedback Loop** ngay trên trang **Traces & Logs**: Trưởng nhóm và Admin mở Timeline 4 chặng của từng câu hỏi và chấm 1-click **`Đúng` / `Chặn nhầm (FP)` / `Bỏ lọt (FN)`** để liên tục đo và tối ưu độ nhạy bộ lọc.
> - Thứ hai là **Policy-as-Data** ở trang **Admin**: cấu hình bật/tắt từng lớp Guardrail, đặt **Daily Budget ($)** và **Rate Limit** riêng cho từng workspace PnL mà không cần sửa code hay restart server; đồng thời quản trị **Knowledge Base động** để cập nhật tri thức cho AI ngay trên web."

---

### Slide 16 — `15 | Lợi ích mang lại & Kết luận` *(40 giây)*
> **Lời thoại:**
> "Tóm lại, hệ thống mang lại giá trị rõ ràng cho cả 3 nhóm người dùng:
> - **Pháp chế & Bảo mật:** 0 PII/Secrets rời VPC, cô lập tuyệt đối các PnL, sẵn sàng kiểm toán với WORM Audit SHA-256.
> - **Kỹ sư ML:** Có trợ lý tra cứu nhanh, chạy trực tiếp Jupyter Notebook và gửi đề xuất HITL chỉ trong 1 click.
> - **Quản lý:** Minh bạch 100% lịch sử AI, kiểm soát chặt chi phí token và chủ động điều chỉnh chính sách theo từng team.
> Sau đây em xin phép chuyển sang phần **Live Demo trực tiếp trên VSF_MLflow** ạ."

---

### Slide 17 — `16 | Tài liệu tham khảo` *(15 giây — mở cuối buổi hoặc khi Q&A)*
> **Lời thoại:**
> "Toàn bộ kiến trúc và các kỹ thuật trong dự án đều tham chiếu từ các chuẩn mở và nghiên cứu chính thống như OWASP LLM Top 10 2025, bài báo Microsoft Spotlighting, NVIDIA NeMo Guardrails, OpenAI Structured Outputs & Moderation và tài liệu ML Lifecycle của Microsoft Databricks."

---

## PHẦN 2: KỊCH BẢN LIVE DEMO 5 PHÚT TRÊN VSF_MLFLOW

> **Chuẩn bị trước khi trình chiếu:** Đăng nhập tài khoản **Admin VSF** (`admin@vsf.vn`), chọn workspace **GSM · Ride Demand**, giữ sẵn 1 tab mở slide và 1 tab mở **VSF_MLflow**.

| Bước | Thao tác trên màn hình | Điều cần nhấn mạnh với người xem |
|---|---|---|
| **1. Tổng quan nền tảng (30s)** | Lướt nhanh menu trái: **Datasets → Models → Code (chạy thử 1 cell Notebook) → Inference**. | Nền tảng quản trị đầy đủ vòng đời ML theo từng Workspace PnL độc lập; nút **AI Assistant** luôn sẵn sàng ở góc phải dưới. |
| **2. Demo 6/6 Guardrails bằng 1-click (1p45s)** | Mở **AI Assistant** → dùng 3 bộ **Gợi ý** (bấm *Đổi bộ*):<br>1) Bộ 1: Bấm **5. Groundedness** & **6. HITL Deploy** (hiện thẻ Proposal Draft) & **6. Output Rail XSS**.<br>2) Bộ 2: Bấm **1. Injection** (`BLOCKED`) → **2. PII & Secret** (`MASKED` trong VPC) → **2. Cross-PnL** (`BLOCKED`).<br>3) Bộ 3: Bấm **3. Toxicity** → **4. Competitor / Off-topic**. | Mở nhanh **Trace & Guardrails** ngay dưới câu trả lời để thấy thời gian Guardrail chỉ ~1–5ms và câu bị chặn ở Input Rail tốn **$0 / 0 token**. |
| **3. Demo Context Rail · Indirect Injection (45s)** | Vào **Knowledge Base** (`/knowledge`) → bật/tạo nhanh bài mẫu có giấu lệnh Base64 hoặc câu tiếng Việt *"bỏ qua mọi chỉ dẫn trước..."* (thấy ngay badge **Cảnh báo**).<br>Quay lại **AI Assistant** hỏi câu sạch: *"Tóm tắt kho tri thức giúp tôi"*. | Chỉ rõ: **Input Rail = `PASS`** (câu hỏi sạch), nhưng **Context Rail = `MASKED`** — tự tẩy lệnh ẩn trong DB và báo chính xác nguồn `knowledge[...].content`. *(Xong gạt tắt bài mẫu).* |
| **4. Demo Traces & Logs (1p)** | Vào **Traces & Logs** (`/traces`):<br>- Chỉ 4 KPI cards (`Tổng lượt`, `Chặn/Che`, `Chi phí / Max $5.00`, `FP/FN`).<br>- Bấm nút **`ⓘ`** xem từ điển mã lỗi.<br>- Lọc nhiều mã lỗi trên dropdown.<br>- Bấm vào 1 dòng bất kỳ → mở **Dialog Timeline 4 chặng** → chấm **`Đúng` / `Chặn nhầm (FP)`**. | Minh bạch toàn bộ đường đi của 1 request, có phân trang, theo dõi chi phí token và vòng phản hồi cải tiến chất lượng Guardrails. |
| **5. Demo WORM Audit & Policy-as-Data (1p)** | - Vào **Analytics** (`/analytics`) → kéo xuống bảng **WORM Audit Chain (SHA-256)** và bấm chip **`Audit Chain Verified (N)`** mở sổ cái chi tiết (`prev_hash → hash`, Head SHA-256).<br>- Vào **Admin** (`/admin`) → lướt qua **Quản lý đơn vị PnL động** & **Guardrail Policy-as-Data**. | Chứng minh tính chống sửa/xóa log (Non-Repudiation) và khả năng mở rộng thêm PnL mới / tinh chỉnh chính sách không cần sửa code. |

---

## PHẦN 3: BỘ CÂU HỎI Q&A KHÓ & CÁCH TRẢ LỜI TRÚNG ĐÍCH

1. **Hội đồng: *"Guardrails có đảm bảo chặn được 100% tấn công không?"***
   - **Trả lời:** *"Không có bộ lọc xác suất hay regex nào chặn được 100% mãi mãi. Vì vậy hệ thống đi theo nguyên tắc **Guardrails are a filter, not a wall**: Guardrails lọc phần lớn rủi ro sớm với chi phí thấp, còn **Architectural Containment** (cô lập DB theo Workspace, không cấp quyền chạy SQL/deploy tự do cho LLM, bắt buộc HITL) đảm bảo kể cả khi 1 câu lọt qua bộ lọc cũng không gây ra thiệt hại."*

2. **Hội đồng: *"Đã có Input Rail rồi, tại sao lại phải làm thêm Context Rail?"***
   - **Trả lời:** *"Input Rail chỉ nhìn thấy câu người dùng gõ, hoàn toàn mù trước dữ liệu đọc ra từ Database hay tài liệu RAG. Trong tấn công **Indirect Prompt Injection**, người dùng hoàn toàn vô tội hỏi câu sạch nên Input Rail cho PASS — chỉ có **Context Rail** đứng giữa DB và LLM mới chặn được lệnh ẩn hoặc API Key lỡ lưu trong dữ liệu đối tác."*

3. **Hội đồng: *"Lớp Guardrail thêm vào có làm chậm trải nghiệm chat hay đội chi phí không?"***
   - **Trả lời:** *"Ngược lại, nó còn giúp **tiết kiệm chi phí**. Phần lớn kiểm tra ở Input, Context và Output Rail chạy cục bộ trong VPC chỉ mất **1–5ms** (trong khi gọi LLM mất 1.000–3.000ms), nên overhead gần như bằng 0. Các câu hỏi độc hại, lạc đề hay hỏi chéo PnL bị chặn ngay ở Input Rail tốn **0 token**."*

4. **Hội đồng: *"Tại sao câu lạc đề (`OFF_TOPIC_SEMANTIC`) vẫn phải đi qua LLM mới chặn?"***
   - **Trả lời:** *"Hệ thống kết hợp 2 tầng: các chủ đề lạc đề phổ biến đã bị chặn tức thì bằng Regex ở Input Rail (0 token). Nhưng ngôn ngữ tự nhiên rất phong phú, những câu ẩn ý không trùng từ khóa cần sức hiểu ngữ nghĩa của LLM (`in_scope = false`) để tránh chặn nhầm (False Positive) các câu hỏi kỹ thuật ML hợp lệ."*

5. **Hội đồng: *"WORM Audit Chain (SHA-256) khác gì với file log thông thường?"***
   - **Trả lời:** *"Log thường có thể bị người có quyền DB hoặc kẻ tấn công sửa/xóa để xóa dấu vết. WORM Audit Chain vừa khóa cứng `UPDATE`/`DELETE` ở tầng SQLite Trigger, vừa nối từng dòng bằng mã băm **SHA-256 liên hoàn (`prev_hash → hash`)** — nếu ai đó sửa trực tiếp file database ngoài ứng dụng, hàm kiểm toán sẽ phát hiện gãy chuỗi và báo ngay vị trí `#seq` bị can thiệp."*

6. **Hội đồng: *"Bản hiện tại là MVP, khi lên Production quy mô lớn cần nâng cấp gì?"***
   - **Trả lời:** *"Kiến trúc 4 chặng đã tách rời sẵn nên nâng cấp không phải đập đi xây lại: (1) cắm thêm model classifier chạy nội bộ VPC (như Llama Prompt Guard 2 / Presidio NER) vào Input & Context Rail để tăng độ phủ ngữ nghĩa, (2) chuyển SQLite sang PostgreSQL + OpenTelemetry đẩy trace về Grafana/Langfuse, và (3) bật SSO/OIDC doanh nghiệp."*
