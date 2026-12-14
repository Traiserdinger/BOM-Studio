# BOM Studio

Ứng dụng desktop Windows giúp soạn BOM linh kiện điện tử và đổ giỏ hàng lên ba shop linh kiện Việt Nam trong một cửa sổ: **TheGioiIC**, **ICDayRoi** và **Điện Tử Tuyết Nga**.

Bạn đưa vào một file BOM (hoặc gõ tìm từng linh kiện), app tự chuyển đổi mã MPN/footprint thành từ khóa shop hiểu được, tìm theo thứ tự ưu tiên, tính đúng số lượng đặt theo quy cách bán của shop, rồi đổ hàng vào giỏ thật trên từng web. Bạn chỉ còn kiểm tra phí ship và bấm đặt hàng.

> App không bao giờ tự bấm nút đặt hàng hay thanh toán. Nó dừng ở bước giỏ hàng.

## Tính năng

- **Nhập BOM**: `.xlsx`, `.xls`, `.csv`, `.tsv` và file `.BOM` xuất từ OrCAD Capture CIS (tự ghép dòng `Reference` bị xuống hàng, tự nhận cột tiếng Việt lẫn tiếng Anh). Cột lạ thì có hộp thoại ghép cột thủ công.
- **Hiểu footprint CAD**: quy đổi footprint IPC-7351 và Samsung sang tên thông dụng (`RESC1005X40N` → `0402`, `CAPC1608X90N` → `0603`, `cap_cl05_sam` → `0402`, `soic127p600x175-8n` → `SOIC-8`).
- **Giải mã MPN thành thông số vật lý** (2 tầng, có cache):
  - Offline: tụ nhôm Panasonic `EEE-*` (`cap_eeefk1e221p` → tụ nhôm SMD 220uF 25V 8x10.2), diode `DIOM*` (SMB/SMC), cuộn cảm `INDPM*`, cầu chì `FUSC*`, đầu nối JST SH, XT30/XT60.
  - Online (tùy chọn): tra web công khai, hoặc Gemini nếu bạn nhập API key trong phần Cài đặt tra cứu.
- **Chuẩn hóa giá trị**: `0.1uF` = `100nF`, `4k7` = `4.7k`, `SMD0402` = `0402`.
- **Khớp theo ưu tiên shop**: TheGioiIC trước, rồi ICDayRoi, rồi Tuyết Nga. Chỉ chuyển shop khi hết hàng, thiếu tồn kho, hoặc không có kết quả khớp chắc chắn. Mỗi dòng BOM chỉ mua ở một shop.
- **Số lượng đặt đúng quy cách**: hỗ trợ hàng bán theo gói/dây (`gói 100 con`) và MOQ + bội số của TheGioiIC (tụ 0402/0603 tối thiểu 20, mỗi lần tăng 10).
- **Đổ giỏ an toàn**:
  - Chặn dòng chưa xác nhận hoặc không tìm thấy.
  - Không đổ trùng khi bấm lại sau lỗi (theo dõi trạng thái từng dòng).
  - Lỗi ở một shop không làm mất kết quả của shop khác.
  - Tùy chọn xóa giỏ cũ trước khi đổ (mặc định tắt).
- **Phiên đăng nhập bền**: ba shop mở trong tab nhúng của app, đăng nhập một lần là nhớ.
- **Lịch sử và ghi nhớ**: tự lưu phiên làm việc, lưu BOM theo tên, nhớ sản phẩm bạn đã chọn cho từng từ khóa.
- **Giao diện**: chế độ sáng/tối, dải tình trạng BOM có lọc nhanh, xóa có Hoàn tác, thông báo nổi, phím Escape đóng hộp thoại.

## Cài đặt và chạy

Yêu cầu: Windows, Node.js 20 trở lên.

```powershell
git clone https://github.com/Traiserdinger/BOM-Studio.git
cd BOM-Studio
npm install
npm run dev
```

Sau khi đã build, có thể mở nhanh bằng cách double-click `Start-BOMApp.bat`:

```powershell
npm run build
.\Start-BOMApp.bat
```

## Cách dùng

1. Mở lần lượt ba tab **TheGioiIC**, **ICDayRoi**, **Tuyết Nga** và đăng nhập tài khoản. Bấm **Kiểm tra đăng nhập** để xác nhận.
2. Quay lại tab **Soạn BOM**, bấm **Import BOM** hoặc gõ nhanh linh kiện (`100nf 0402`, `SMBJ15A`).
3. Bấm **Tìm tự động toàn bộ BOM**. Dòng nào **Cần xác nhận** thì bấm vào để so sánh kết quả ba shop và chọn.
4. Bấm **Đổ giỏ lên 3 web**. App mở sẵn trang giỏ hàng của từng shop để bạn kiểm tra và đặt hàng.

## Lệnh phát triển

| Lệnh | Việc |
|---|---|
| `npm run dev` | Chạy app ở chế độ phát triển |
| `npm run build` | Build vào `out/` |
| `npm run typecheck` | Kiểm tra kiểu TypeScript |
| `npm test` | Chạy toàn bộ test (Vitest) |

## Cấu trúc mã nguồn

```text
src/
├── shared/types.ts        Kiểu dữ liệu chung và hợp đồng IPC (BomApi)
├── core/                  Logic thuần, không phụ thuộc Electron
│   ├── bom-parser.ts        Đọc Excel/CSV/OrCAD .BOM
│   ├── query-normalizer.ts  Chuẩn hóa giá trị, footprint, quy cách, số lượng đặt
│   ├── spec-enricher.ts     Giải mã MPN/footprint thành thông số vật lý
│   ├── matcher.ts           Khớp sản phẩm theo ưu tiên shop
│   ├── rate-limiter.ts      Giới hạn request song song mỗi shop
│   └── storage.ts           Lưu trữ JSON cục bộ (ghi nguyên tử)
├── adapters/              Tìm kiếm và giỏ hàng cho từng shop
│   ├── thegioiic.ts         Next.js + API giỏ hàng riêng
│   ├── storefront.ts        Adapter dùng chung cho nền Sapo/Haravan
│   ├── icdayroi.ts          Cấu hình Sapo
│   └── tuyetnga.ts          Cấu hình Haravan
├── main/                  Tiến trình chính Electron
│   ├── shop-views.ts        Ba tab web nhúng, phiên persist:shops
│   ├── cart-sync.ts         Đổ giỏ chống trùng, cô lập lỗi theo shop
│   └── ipc.ts               Các kênh IPC
├── preload/index.ts       Cầu nối window.bomApi
└── renderer/              Giao diện React
tests/                     Test Vitest, kèm HTML mẫu thật của ba shop
docs/                      Thiết kế, kế hoạch, review giao diện
```

## Dữ liệu cục bộ

App lưu phiên làm việc, BOM đã lưu, mapping đã học, cài đặt và cache tra cứu trong thư mục dữ liệu người dùng của Electron (`%APPDATA%\bom-app`). Gemini API key (nếu nhập) cũng nằm ở đây, không nằm trong repo.

## Lưu ý

- Adapter đọc cấu trúc trang thật của từng shop. Khi shop đổi giao diện, cần cập nhật file adapter tương ứng và HTML mẫu trong `tests/adapters/fixtures/`.
- App giới hạn tốc độ tìm kiếm (tối đa 2 request song song mỗi shop) để không gây tải cho shop.
