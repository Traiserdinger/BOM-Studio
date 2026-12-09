# Thiết kế Nâng cấp: Tra cứu & Chuyển đổi MPN/Footprint → Thông số Vật lý (Smart MPN Enrichment)

**Ngày:** 2026-12-09  
**Trạng thái:** Sẵn sàng phê duyệt

---

## 1. Vấn đề & Mục tiêu

Khi import file BOM xuất từ OrCAD Capture CIS / SnapEDA / Ultra Librarian (ví dụ `RASPBERRYPI4DRONEHAT.BOM`), cột `PCB Footprint` và `Part` chứa nhiều mã MPN hoặc tên footprint theo chuẩn IPC-7351 / hãng sản xuất (`cap_eeefk1e221p`, `CAP_EEEFP1V331AP`, `DIOM6959X245N`, `JST_SM05B-SRSS-TBLFSN`, `amass_xt30upb-m`). Các shop linh kiện Việt Nam (`TheGioiIC`, `ICDayRoi`, `Tuyết Nga`) **không tìm ra** bằng những chuỗi này mà bán theo thông số thực tế: **loại linh kiện + SMD/THT + giá trị + điện áp (V) + kích thước cơ khí (ví dụ `8x10.2`, `10x10.5`)**.

**Mục tiêu của đợt nâng cấp này:**
- Trước khi tìm trên 3 shop VN, tự động phân giải mã MPN / footprint CAD thành thông số vật lý (`SMD`/`THT`, điện áp, kích thước `DxL mm`, kiểu chân phổ thông) để sinh ra chuỗi truy vấn phù hợp với cách đặt tên của shop VN và nới dần hợp lý nếu tìm chi tiết chưa ra.
- Lưu kết quả phân giải vào **cache local** để các lần tìm lại chạy tức thì.
- Mở rộng ô `Từ khóa tìm` trên bảng BOM cho dễ đọc/sửa và hiển thị gọn các thẻ thông số đã nhận diện (`SMD`, `25V`, `8x10.2mm`...).

---

## 2. Phương án đã chọn (2 tầng kết hợp + tùy chọn AI)

| Phương án | Đánh giá |
|---|---|
| **1. Giải mã offline + Tra cứu web công khai có cache** *(Đã chọn làm nền mặc định)* | Không cần API key, miễn phí, chạy nhanh nhờ cache local. |
| **2. Tùy chọn Gemini API key trong Cài đặt** *(Đã chọn làm lớp tăng cường tùy chọn)* | Khi người dùng nhập Gemini API key, xử lý cực chuẩn các mã lạ (connector, tụ nhôm, module) và lưu cache dùng lại. |
| **3. Chỉ giải mã offline** *(Loại)* | Không tự biết kích thước cơ khí chính xác (`8x10.2` vs `10x10.5`) với các mã không mã hóa kích thước trong tên. |

---

## 3. Kiến trúc & Luồng hoạt động

### 3.1. Bộ phân giải thông số 2 tầng (`src/core/spec-enricher.ts`)
Đầu vào là thông tin dòng BOM (`value`, `footprint`, `mpn`, `rawName`, `query`). Đầu ra là `EnrichedSpec`:
`{ componentType?, mounting?: 'SMD' | 'THT', value?, voltage?, dimensions?, packageName?, shopQueries: string[], source: 'offline' | 'web' | 'gemini' }`

1. **Tầng 1 — Giải mã Offline (tức thì, không cần mạng):**
   - **Tụ nhôm SMD Panasonic (`EEE-FK`, `EEE-FP`, `EEE-FC`, `EEE-FT`, `EEE-HA`...):** Tự tách điện áp từ mã (`0J`=6.3V, `1A`=10V, `1C`=16V, `1E`=25V, `1V`=35V, `1H`=50V, `1J`=63V), tách điện dung (`221` → `220uF`, `331` → `330uF`), gắn `mounting: 'SMD'`, `componentType: 'Tụ nhôm'`.
   - **Footprint cơ khí IPC-7351:** `DIOM6959X245N` → `SMC` (`DO-214AB`), `DIOM5336X250N` → `SMB` (`DO-214AA`), `INDPM120120X800N` → `Cuộn cảm dán SMD 12x12`, `FUSC6125X279N` → `Cầu chì dán SMD`.
   - **Đầu nối phổ biến:** `JST_SM05B-SRSS` → `JST SH 1.0mm 5P SMD` (tự nhận số chân `04B`→4P, `05B`→5P, `06B`→6P), `amass_xt30...` → `Jack XT30`.
2. **Tầng 2A — Tra cứu Web công khai (khi thiếu thông số kích thước `DxL` hoặc mã lạ, mặc định bật):**
   - Kiểm tra `enrichment-cache.json` trong `LocalStore` trước.
   - Nếu chưa có cache và dòng BOM chứa mã MPN/footprint hãng (như `EEE-FK1E221P`, `EEEFP1V331AP`), truy vấn nhanh nguồn dữ liệu linh kiện công khai (timeout 6 giây, không chặn lỗi) để rút trích `SMD/THT`, `điện áp (V)`, `kích thước (ví dụ 8x10.2, 10x10.5)` và lưu vào cache local.
3. **Tầng 2B — Tùy chọn Gemini API (chỉ chạy khi người dùng nhập Gemini API key trong Cài đặt):**
   - Gửi thông tin dòng BOM lên Gemini (`gemini-2.5-flash`) yêu cầu trả JSON cấu trúc (`componentType`, `mounting`, `value`, `voltage`, `dimensions`, `packageName`, `shopQueries[]`), rồi lưu vào `enrichment-cache.json`.

### 3.2. Chuỗi truy vấn nới dần cho 3 shop VN (`src/core/query-normalizer.ts` & `src/core/matcher.ts`)
Khi đã có `EnrichedSpec`, bộ tìm kiếm tạo chuỗi từ khóa từ chi tiết đến tổng quát:
- Ví dụ `220 uF cap_eeefk1e221p` → `["tụ nhôm SMD 220uF 25V 8x10.2", "tụ nhôm SMD 220uF 25V", "tụ SMD 220uF 25V", "220uF 25V SMD", "220uF SMD"]`.
- Ví dụ `10 uF 0603` → `["10uF 0603", "tụ dán 0603 10uF", "10uF"]`.
- Nếu shop tìm được sản phẩm khớp cả giá trị + kiểu gắn/kích thước (hoặc điện áp) thì đánh dấu khớp chính xác; nếu chỉ khớp 1 phần thì đánh dấu `Cần xác nhận` để người dùng chọn.

### 3.3. Cải thiện giao diện (`src/renderer/`)
- Mở rộng cột **Từ khóa tìm** trong `BomTable.tsx` (tăng `min-width` input lên ~190–220px) để thấy đầy đủ từ khóa mà không bị cắt chữ.
- Hiển thị thẻ nhỏ (`SMD`, `25V`, `8x10.2mm`) ngay dưới tên linh kiện trên dòng BOM sau khi phân giải.
- Thêm tab **Cài đặt tra cứu** trong modal `Lịch sử BOM & Mapping` cho phép: bật/tắt tra cứu web công khai, nhập/xóa Gemini API key (tùy chọn), và xóa cache phân giải MPN.
