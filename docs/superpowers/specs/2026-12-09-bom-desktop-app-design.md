# Thiết kế Ứng dụng Desktop Soạn BOM Tự Động (BOMApp)

**Ngày:** 2026-12-09  
**Trạng thái:** Sẵn sàng phê duyệt (đã qua rà soát độc lập và bổ sung quyết định từ người dùng)

---

## 1. Mục đích & Vấn đề cần giải quyết (Intent & Why)

Khi mua linh kiện điện tử theo bảng BOM tại Việt Nam, người dùng hiện phải mở lần lượt 3 website (**TheGioiIC**, **ICDayRoi**, **Điện Tử Tuyết Nga**), gõ từng từ khóa tìm kiếm (tìm rộng với linh kiện thụ động như `100nf 0402`, hoặc gõ tên chung rồi thu hẹp với IC như `SMBJ` → `SMBJ15A`), tự lọc chọn sản phẩm, rồi tự ghi nhớ và tổng hợp lại xem dòng BOM nào mua ở shop nào để không bị sót hoặc mua trùng.

**BOMApp** gom toàn bộ quy trình này vào **một ứng dụng Windows duy nhất**: người dùng đăng nhập sẵn tài khoản trên cả 3 shop ngay trong app, đưa file BOM vào hoặc gõ tìm từng linh kiện, duyệt và chọn sản phẩm trên một bảng tập trung, sau đó bấm 1 nút để app tự động đổ toàn bộ linh kiện đã chọn vào giỏ hàng thật trên từng website và mở sẵn trang thanh toán cho người dùng kiểm tra, chốt đơn.

---

## 2. Mục tiêu, Không phải mục tiêu & Điều cần tránh

### Mục tiêu (Goals)
- **Một cửa sổ duy nhất:** Kết hợp không gian làm việc soạn BOM và 3 tab trình duyệt nhúng (`thegioiic.com`, `icdayroi.com`, `dientutuyetnga.com`) với phiên đăng nhập được lưu bền vững giữa các lần mở app.
- **Nhập liệu linh hoạt:** Hỗ trợ cả import file BOM (`.xlsx`, `.csv`) lẫn gõ tìm thủ công từng linh kiện.
- **Tìm kiếm thông minh theo ưu tiên shop:** Tự động chuẩn hóa từ khóa từ dòng BOM (giá trị, kiểu chân, mã IC) và tìm trên **TheGioiIC trước**; chỉ tự động tìm sang **ICDayRoi** rồi **Điện Tử Tuyết Nga** khi shop trước hết hàng hoặc không có sản phẩm phù hợp (người dùng vẫn có thể bấm so sánh/đổi sang shop khác cho từng dòng bất kỳ lúc nào).
- **Quản lý giỏ hàng đồng bộ:** Hiển thị 3 giỏ con theo shop ngay trong app (số lượng, đơn giá, thành tiền, danh sách món thiếu), và đẩy chính xác danh sách sản phẩm + số lượng vào giỏ hàng thật trên cả 3 web bằng phiên đăng nhập của người dùng.
- **Tái sử dụng thói quen mua hàng:** Lưu lịch sử BOM và ghi nhớ các cặp ánh xạ từ khóa → sản phẩm đã chọn để các lần soạn BOM sau khớp nhanh và chính xác hơn.

### Không phải mục tiêu (Non-goals)
- Không tự động bấm nút "Đặt hàng / Thanh toán" cuối cùng thay người dùng (tránh rủi ro đặt nhầm linh kiện, phí ship bất thường, hoặc kẹt bước OTP/chuyển khoản).
- Không hỗ trợ sàn thương mại điện tử đa gian hàng (Shopee, Lazada) hoặc nhà phân phối quốc tế (Mouser, DigiKey, LCSC) trong phiên bản đầu.
- Không đồng bộ đám mây hay quản lý nhiều tài khoản/nhóm người dùng — đây là công cụ desktop cá nhân chạy hoàn toàn trên máy người dùng.

### Điều cần tránh (Anti-goals)
- **Đổ nhầm hàng vào giỏ mà người dùng không biết:** Mọi dòng BOM phải hiển thị rõ tên sản phẩm khớp được, quy cách/giá và tình trạng còn hàng trước khi đẩy lên web.
- **Bắt đăng nhập lại mỗi lần mở app:** Phiên đăng nhập (cookies/storage) của 3 shop phải được lưu bền vững trong profile riêng của app.
- **Gửi yêu cầu ồ ạt làm shop chặn IP:** Phải giới hạn tốc độ tìm kiếm (concurrency/rate limit) hợp lý cho từng shop.

---

## 3. Các phương án đã cân nhắc (Approaches)

| Phương án | Cách hoạt động | Ưu điểm | Nhược điểm |
|---|---|---|---|
| **1. Web App local + Playwright** | Giao diện chạy trên `localhost`, backend Node tìm kiếm & mở cửa sổ Chromium riêng để đăng nhập và đổ giỏ. | Tìm kiếm nhanh, nhẹ, dễ bảo trì. | Phải mở file chạy server nền; giao diện BOM và 3 tab web tách làm 2 cửa sổ khác nhau. |
| **2. Chrome Extension** | Tiện ích cài thẳng vào Chrome/Edge đang dùng, tận dụng cookie đăng nhập sẵn có. | Không cần đăng nhập lại, không cần chạy server nền. | Bị giới hạn bởi sandbox trình duyệt khi xử lý file Excel, lưu lịch sử BOM và tùy biến bộ phân tích từ khóa. |
| **3. Desktop App đóng gói (Electron)** *(Người dùng chọn)* | Ứng dụng Windows độc lập tích hợp cả màn hình soạn BOM lẫn 3 tab web nhúng (`WebContentsView`) dùng chung phiên đăng nhập bền vững. | Tất cả gọn trong 1 cửa sổ ứng dụng duy nhất; đăng nhập 1 lần dùng lâu dài; vừa có sức mạnh Node.js để parse Excel/HTML và lưu dữ liệu local, vừa thao tác trực tiếp trên trang web thật. | Bộ cài nặng hơn (nhúng Chromium), cấu trúc build phức tạp hơn Web App local. |

**Lựa chọn:** Người dùng chọn **Phương án 3 (Electron Desktop App)** vì muốn trải nghiệm phần mềm desktop trọn vẹn, tất cả BOM và 3 trang web nằm trong cùng một cửa sổ.

---

## 4. Kiến trúc & Trải nghiệm sản phẩm

### 4.1. Bố cục cửa sổ chính
Ứng dụng có thanh tab trên cùng chuyển nhanh giữa không gian BOM và 3 trang web nhúng:

```text
+-------------------------------------------------------------------------+
| [ Soạn BOM ] | [ TheGioiIC (12) ● ] | [ ICDayRoi (3) ● ] | [ Tuyết Nga (1) ● ] |
+-------------------------------------------------------------------------+
| [Import BOM (.xlsx/.csv)] [Gõ tìm nhanh: 100nf 0402... ] [Tìm tất cả]   |
+---------------------------------------------------+---------------------+
| BẢNG BOM (35 dòng)                                | GIỎ HÀNG TRONG APP  |
| # | Đầu vào BOM | Từ khóa   | SL | Sản phẩm chọn  |                     |
| 1 | C1 100nF    | 100nf 0402| 20 | [TGIC] Tụ...   | TheGioiIC  (12 món) |
|   | 0402        |           |    | 1.200đ (Còn)   | Tạm tính: 145.000đ  |
| 2 | D1 SMBJ15A  | SMBJ15A   | 5  | [ICDR] Diode.. |                     |
|   |             |           |    | 3.500đ (Còn)   | ICDayRoi   (3 món)  |
| 3 | U1 STM32... | STM32F103 | 2  | [Chưa chọn ▼]  | Tạm tính:  42.000đ  |
| ...                                               |                     |
|                                                   | Tuyết Nga  (1 món)  |
|                                                   | Tạm tính:  18.000đ  |
|                                                   |                     |
|                                                   | [ ] Xóa giỏ cũ web  |
|                                                   | [Đổ giỏ lên 3 web ] |
+---------------------------------------------------+---------------------+
```
*(Dấu chấm xanh `●` báo trạng thái đã đăng nhập trên từng tab shop; số trong ngoặc là số món trong giỏ dự kiến.)*

### 4.2. Luồng sử dụng chuẩn
1. **Đăng nhập 1 lần:** Người dùng chuyển sang 3 tab `TheGioiIC`, `ICDayRoi`, `Tuyết Nga` ngay trong app và đăng nhập tài khoản như trình duyệt bình thường. Phiên đăng nhập được Electron lưu bền vững trong partition `persist:shops`.
2. **Nạp BOM hoặc tìm lẻ:**
   - **Import file BOM:** Kéo thả hoặc chọn file `.xlsx` / `.csv`. App tự nhận diện (và cho phép người dùng chỉnh lại nhanh nếu cần) các cột: `Value / Tên linh kiện`, `Footprint / Package`, `MPN / Part Number`, `Quantity`, `Designator`.
   - **Gõ tìm nhanh:** Nhập trực tiếp chuỗi như `100nf 0402` hoặc `SMBJ15A` + số lượng để thêm dòng vào bảng BOM hiện tại.
3. **Chuẩn hóa từ khóa, Quy đổi đóng gói & Tìm kiếm theo thứ tự ưu tiên:**
   - **Linh kiện thụ động:** Tách giá trị (`100nF`, `10k`, `4.7uF`) + kiểu chân (`0402`, `0603`, `0805`, `1206`) + điện áp/sai số (nếu có). Thử truy vấn kết hợp trước (ví dụ `100nf 0402`), nếu không ra kết quả thì nới dần (ví dụ đổi đơn vị `0.1uF 0402` hoặc bỏ bớt thuộc tính phụ).
   - **IC / Linh kiện tích cực:** Tìm đúng mã MPN trước (`SMBJ15A`). Nếu không có kết quả, tự thử cắt hậu tố đóng gói/cuộn (ví dụ `-TR`, `T/R`) hoặc tìm theo tiền tố ngắn hơn (`SMBJ15`, `SMBJ`) để hiển thị danh sách cho người dùng chọn.
   - **Tiêu chí khớp chắc chắn & Chặn đẩy nhầm *(đề xuất của người thiết kế)*:**
     - Một kết quả chỉ được coi là **Khớp chắc chắn (auto-selected)** và dừng fallback khi: (a) còn hàng và đủ số lượng (nếu shop có hiển thị tồn kho), và (b) khớp đúng mã MPN (với IC) hoặc khớp đồng thời giá trị + kiểu chân (với linh kiện thụ động), hoặc nằm trong bộ nhớ mapping đã từng được người dùng xác nhận.
     - Kết quả tìm nới rộng / khớp tiền tố (ví dụ tìm `SMBJ15A` ra `SMBJ5.0A`, hoặc thiếu kiểu chân) **không** làm dừng fallback sang shop tiếp theo và chỉ gắn trạng thái **Cần xác nhận** — bị chặn khỏi nút đổ giỏ hàng cho đến khi người dùng chủ động chọn/xác nhận.
   - **Thứ tự ưu tiên shop & Xử lý thiếu tồn kho *(người dùng đã chốt)*:**
     - Mỗi dòng BOM chỉ gắn **1 shop duy nhất** (không tách lẻ 1 dòng BOM ra nhiều shop).
     - Mặc định tìm trên **TheGioiIC** trước; nếu hết hàng, không có sản phẩm khớp chắc chắn, hoặc số tồn kho hiển thị ít hơn số lượng cần đặt thì tự động tìm tiếp trên **ICDayRoi**, rồi **Điện Tử Tuyết Nga**.
   - **Quy đổi số lượng theo gói/dây *(người dùng đã chốt)*:**
     - Tự động nhận diện quy cách đóng gói từ tiêu đề/mô tả sản phẩm (ví dụ: `gói 100 con`, `dây 50 cái`, `10pcs`, `combo 20`).
     - Bảng BOM tách rõ `SL theo BOM` (`bomQty`), `Quy cách` (`packSize`, mặc định `1`), và `SL cần đặt` (`orderQty = ceil(bomQty / packSize)`). Người dùng luôn có thể chỉnh tay `SL cần đặt` trực tiếp trên bảng; khi đổ giỏ hàng lên web, app luôn đẩy theo `orderQty`.
   - **Bộ nhớ gợi ý (Mapping cache):** Nếu một tổ hợp từ khóa từng được người dùng chọn sản phẩm trước đó và sản phẩm đó vẫn còn hàng, ưu tiên gắn sẵn sản phẩm đó.
4. **Duyệt & Chỉnh sửa trên bảng BOM:**
   - Người dùng bấm vào bất kỳ dòng nào để mở khung chọn nhanh (hiện danh sách kết quả của TheGioiIC, kèm tab/nút tải kết quả của ICDayRoi và Tuyết Nga để so sánh giá hoặc đổi shop bằng 1 click).
   - Cho phép sửa lại từ khóa tìm kiếm của riêng dòng đó và tìm lại ngay lập tức (phục vụ trường hợp tìm rộng kiểu `SMBJ` rồi chọn `SMBJ15A`).
   - Những dòng không tìm thấy ở cả 3 shop được đánh dấu rõ màu cảnh báo để người dùng xử lý thủ công, không bị sót.
5. **Đổ giỏ hàng lên 3 web & Mở thanh toán:**
   - Khi người dùng bấm **"Đổ giỏ lên 3 web"** (hoặc nút riêng cho từng shop):
     - App kiểm tra trạng thái đăng nhập của từng shop có món cần mua; nếu shop nào chưa đăng nhập thì báo rõ và chuyển sang tab shop đó để đăng nhập trước.
     - App thêm từng sản phẩm + số lượng tương ứng vào giỏ hàng thật trên từng website thông qua phiên `persist:shops` của tab web nhúng.
     - Hiển thị tiến trình theo từng dòng (thành công / lỗi / hết hàng đột xuất) để người dùng biết chính xác món nào đã vào giỏ web.
     - Sau khi hoàn tất, các tab shop có hàng được điều hướng sẵn tới trang giỏ hàng / thanh toán để người dùng chuyển qua từng tab, kiểm tra phí ship và bấm đặt hàng.

### 4.3. Kiến trúc kỹ thuật & Tích hợp 3 Website
*Các quyết định kỹ thuật dưới đây là đề xuất của người thiết kế để đảm bảo tính mô-đun và dễ bảo trì:*

- **Nền tảng & Stack *(đề xuất)*:**
  - **Electron + TypeScript + React + Vite** (dùng `electron-vite` để cấu trúc rõ `main`, `preload`, `renderer`).
  - Dùng **`WebContentsView`** (API hiện đại của Electron) cho 3 tab web nhúng với `partition: 'persist:shops'` để đảm bảo tính ổn định, hiệu năng và bảo mật tốt hơn thẻ `<webview>` cũ.
  - Parse file BOM bằng thư viện **`xlsx` (SheetJS)** (hỗ trợ cả `.xlsx`, `.xls`, `.csv`).
  - Parse HTML tìm kiếm bằng **`cheerio`** chạy trong tiến trình `main` của Electron.
  - Lưu trữ local (dự án BOM đã lưu, mapping linh kiện đã học, cài đặt ưu tiên shop) bằng file JSON cấu trúc hoặc SQLite trong `app.getPath('userData')`.
- **Kiến trúc Adapter tách biệt theo từng shop (`ShopAdapter`):**
  Mỗi website được bọc trong một module riêng cài đặt cùng một giao diện chuẩn (`search`, `addToCart`, `clearCart`, `checkLogin`, `getCartUrl`), giúp khi 1 web thay đổi giao diện chỉ cần sửa đúng 1 file adapter:
  - **TheGioiIC (`thegioiic.com` — web tự xây):** Tìm kiếm qua `https://www.thegioiic.com/search?q=<query>` (đã kiểm tra trả HTML 200 OK chứa kết quả trực tiếp). Thao tác thêm giỏ hàng thực hiện qua phiên đã đăng nhập trong `WebContentsView` (gọi endpoint thêm giỏ hoặc kích hoạt thao tác DOM an toàn trên trang sản phẩm/giỏ hàng).
  - **ICDayRoi (`icdayroi.com` — nền tảng Sapo):** Tìm kiếm qua `https://icdayroi.com/search?query=<query>` (đã kiểm tra trả HTML 200 OK). Thêm giỏ hàng tận dụng AJAX Cart API chuẩn của Sapo (`/cart/add.js` với `variantId` và `quantity`) chạy trong ngữ cảnh phiên của tab `icdayroi.com`.
  - **Điện Tử Tuyết Nga (`dientutuyetnga.com` — nền tảng Haravan):** Tìm kiếm qua `https://dientutuyetnga.com/search?type=product&q=<query>` (đã kiểm tra trả HTML 200 OK). Thêm giỏ hàng tận dụng AJAX Cart API chuẩn của Haravan (`/cart/add.js` với `id` và `quantity`) chạy trong ngữ cảnh phiên của tab `dientutuyetnga.com`.
- **Xử lý giỏ hàng cũ & Chống đổ trùng khi thử lại *(đề xuất)*:**
  - Có tùy chọn checkbox **"Xóa giỏ cũ trên web trước khi đổ"** (mặc định tắt để tránh xóa nhầm đồ người dùng đang để sẵn trên web).
  - Mỗi dòng BOM theo dõi trạng thái đẩy giỏ riêng (`chưa đổ` / `đã đổ` / `đã sửa` / `lỗi`). Khi người dùng bấm thử lại sau lỗi cục bộ hoặc thêm vài dòng mới mà **không** bật xóa giỏ cũ, app chỉ đẩy các dòng `chưa đổ` / `lỗi` (hoặc hỏi rõ nếu dòng `đã đổ` bị thay đổi số lượng) để không bị cộng dồn gấp đôi số lượng trên web.
- **Lịch sử BOM & Quản lý mapping đã học *(đề xuất)*:**
  - Tự động lưu không gian BOM hiện tại khi đóng app; hỗ trợ menu **"BOM gần đây"** gọn nhẹ để lưu/mở lại các bảng BOM theo tên kèm nút làm mới giá & tồn kho thực tế khi mở lại.
  - Có mục quản lý nhỏ cho phép xem và xóa các cặp từ khóa → sản phẩm đã học nếu người dùng đổi ý.
- **Giới hạn tải *(đề xuất)*:** Mỗi shop chạy tối đa 2–3 request tìm kiếm song song, có timeout (10 giây) và retry nhẹ khi lỗi mạng, tránh bị chặn hoặc làm chậm trang web.

---

## 5. Phạm vi để lại cho người triển khai (Left to the Builder)

- Kiểm tra DOM thực tế của trang tìm kiếm, trang chi tiết sản phẩm (lấy `variantId` trên Sapo/Haravan, cơ chế thêm giỏ hàng trên TheGioiIC) và dấu hiệu nhận biết trạng thái đăng nhập của cả 3 website để viết chính xác 3 adapter.
- Thiết kế chi tiết giao diện (CSS/Tailwind, màu sắc, bảng dữ liệu, modal ánh xạ cột BOM, thanh tiến trình đổ giỏ).
- Thiết lập bộ test đơn vị cho bộ chuẩn hóa từ khóa BOM (passives + ICs), bộ parser file BOM và các HTML fixture parser của 3 shop.
- Cấu hình đóng gói bản build Windows (`electron-builder` tạo file `.exe` hoặc bản portable).
