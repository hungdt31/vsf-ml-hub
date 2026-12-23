# VSF ML Flow (Đơn giản · Cô lập theo Team PnL · Apple Liquid Glass)

Hệ thống ML Hub gọn gàng, trực quan gồm **5 trang nghiệp vụ cốt lõi + Luồng Đề xuất & Duyệt + Quản trị Team (Admin) + AI Copilot an toàn**:

1. **Datasets**: Danh sách các bộ dữ liệu của từng team PnL (kèm nguồn, số dòng, phân loại PII, các cột chính và thêm mới).
2. **Models**: Danh sách các mô hình đã huấn luyện, phiên bản, chỉ số metrics, trạng thái (`production` / `staging` / `draft`) và nút đề xuất nhanh.
3. **Notebooks**: Lưu trữ, tạo mới và chỉnh sửa trực tiếp các code notebook Python/Markdown của team.
4. **Inference**: Lưu các mô hình đã train và triển khai — cho phép nhập thông số và **test output trực tiếp** ngay trên giao diện.
5. **Thống kê**: Biểu đồ lượt gọi Inference theo ngày, latency trung bình theo endpoint và trạng thái chuỗi Audit SHA-256.
6. **Đề xuất (Proposals)**: Nhân viên gửi đề xuất phát triển/triển khai/retrain ML (hoặc nhờ AI Copilot soạn nháp) → **Trưởng nhóm (Team Lead)** duyệt hoặc từ chối (duyệt `deploy_model` tự động cập nhật model lên Production & Inference!).
7. **Quản trị Team (Admin)**: Admin tạo không gian làm việc riêng cho từng team PnL, tạo tài khoản thành viên và gán quyền `Trưởng nhóm` hoặc `Thành viên`.

## Khởi chạy
```bash
cd /home/trihung/WORKSPACE/guardrails/vsf-ml-hub
chmod +x start.sh
./start.sh
```
Mở `http://localhost:5173` và dùng bộ chọn tài khoản ở góc trên bên trái để thử các vai trò **Admin VSF**, **Trưởng nhóm**, và **Nhân viên**.
