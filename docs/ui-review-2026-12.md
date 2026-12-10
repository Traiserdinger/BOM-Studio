# Review giao diện `src/renderer/` (12/2026)

Phạm vi: màn hình Soạn BOM (thanh công cụ, bảng BOM, panel giỏ hàng), drawer Chọn / So sánh, 2 modal.
Kỹ năng dùng: `frontend-design`, `smooth-ux`, `ui-ux-behaves:review`.

## Đã tốt, giữ nguyên
- Token màu, font, bo góc đã khớp WebSource (Solder, ENIG, Studio/Paper, đèn bàn `--lamp`, lưới chấm).
- Thanh tab 48px, chấm đăng nhập, badge shop theo màu, `tabular-nums` cho số tiền và số lượng.
- Bảng giữ chỉ số dòng, tô màu dòng cần xác nhận / không tìm thấy; ô SL đặt hiển thị đúng quy cách `≥20 (+10)`.

## Phát hiện

| Mức | Nguyên tắc / behave | Ở đâu | Cách sửa |
|---|---|---|---|
| Nghiêm trọng | Hành động phá huỷ không có đường lui (H3 User control) | "Xóa bảng", nút × xoá dòng, xoá BOM đã lưu, xoá mapping | Xoá dòng và xoá bảng: xoá ngay + toast **Hoàn tác**. Xoá BOM / mapping (không hoàn tác được): bấm 2 lần để xác nhận |
| Cao | Visibility of status (H1): không thấy BOM đã "sẵn sàng" bao nhiêu | Bảng, panel giỏ | Dải **Tình trạng BOM** phân đoạn (khớp / cần xác nhận / không thấy / chờ tìm) phía trên bảng, mỗi đoạn là bộ lọc; thẻ shop ghi "x/y sẵn sàng", nút đổ giỏ ghi số dòng sẽ đổ thật |
| Cao | Toast làm nhảy bảng, lỗi tự tắt sau 4s (passive: error stays) | `App.tsx` toast chèn giữa toolbar và bảng | Toast nổi góc dưới, tối đa 3, lỗi giữ đến khi đóng, dừng đếm khi rê chuột, có nút hành động |
| Cao | Dialog: không có Escape, không giữ focus, drawer thiếu `role="dialog"` | Drawer, 2 modal | Hook dùng chung: Escape đóng, focus vào phần tử đầu, trả focus về nút đã mở |
| Trung bình | Busy trông như disabled (mờ 45%), nhãn đổi làm nút co giãn; không có trạng thái nhấn | Mọi nút | `aria-busy` giữ độ đậm, spinner + động từ "Đang…", `:active` scale .97 |
| Trung bình | Không có trạng thái loading lần đầu: hiện "Chưa có linh kiện" rồi mới nạp workspace | Bảng | Skeleton dòng bảng khi đang nạp; skeleton ô sản phẩm khi dòng đang tìm |
| Trung bình | Ngôn ngữ (H2): tiến trình đổ giỏ hiện `pushing` / `failed` tiếng Anh | Panel giỏ | Dịch trạng thái sang tiếng Việt |
| Thấp | Empty state không có nút hành động, nhắc sai tên nút, thiếu OrCAD | Bảng trống | Nút "Import BOM" ngay trong empty state, liệt kê đúng định dạng |
| Thấp | Tiêu đề cột viết HOA toàn bộ, tab shop ghi "(0)" | Bảng, thanh tab | Chữ thường câu, đếm dạng huy hiệu nhỏ, ẩn khi 0 |

## Hướng thiết kế
Một điểm nhấn duy nhất: dải Tình trạng BOM như lớp đồng trên bo mạch: các đoạn màu Solder / ENIG / Alert / Mist ngăn bởi "pad" mạ vàng mảnh, đọc được tỷ lệ cả BOM trong một cái liếc. Phần còn lại giữ yên tĩnh theo token sẵn có.

## Tiêu chí nghiệm thu
1. Xoá 1 dòng hoặc "Xóa bảng" hiện toast có nút Hoàn tác; bấm Hoàn tác khôi phục đúng vị trí dòng.
2. Xoá BOM đã lưu / mapping cần bấm lần 2 trong 3 giây mới xoá.
3. Toast lỗi không tự tắt; toast không làm bảng dịch chuyển.
4. Escape đóng drawer và modal, focus quay lại nút đã mở.
5. Bấm một đoạn trên dải Tình trạng lọc bảng; số thứ tự dòng giữ nguyên số gốc; bấm lại bỏ lọc.
6. Thẻ shop hiển thị số dòng sẵn sàng; dòng `needs_confirmation` / `unmatched` vẫn bị chặn đổ giỏ như cũ.
7. `.top-tab-bar` vẫn cao đúng 48px; `npm run typecheck`, `npm test`, `npm run build` xanh.
