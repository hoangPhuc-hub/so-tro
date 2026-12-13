# Sổ Trọ (web)

[Mở Sổ Trọ](https://hoangphuc-hub.github.io/so-tro/) · [Giấy phép MIT](LICENSE)

PWA quản lý phòng trọ: chụp công tơ điện, lập phiếu thu kèm mã VietQR, gửi ảnh
qua Zalo, ghi thu tiền, theo dõi công nợ. Dữ liệu lưu trên máy (localStorage),
sao lưu/khôi phục bằng tệp JSON. Không cần máy chủ, không cần in ấn.

## Thu tiền cho khách không dùng điện thoại

Nếu khách muốn giữ giấy nhưng nhà không có máy in, có thể dùng một trang sổ cho
từng phòng. Khách giữ sổ và mang theo khi đóng tiền.

1. Chọn phòng → **Xem cho khách** để đối chiếu các khoản trước khi nhận tiền.
   Bảng này không chứa tài khoản ngân hàng và chưa phải là biên nhận.
2. Khi đã nhận tiền, chọn **Thu tiền mặt**, nhập số tiền thực nhận và xác nhận.
   App hiện **biên nhận trên màn hình** gồm: phòng, ngày, mã
   lần thu, số tiền thực nhận, từng kỳ được trừ (kèm chỉ số điện và từng khoản
   tiền), tổng phiếu, số áp dụng cho kỳ đó và số dư **ngay sau lần thu** — số
   này không đổi khi thu hay huỷ các lần sau. Với khoản cũ không có số dư
   đã lưu, app ghi rõ số nợ hiện tại.
3. Khối **Chép vào sổ** cho sẵn một dòng mỗi lần thu để chép tay vào sổ của
   khách, ví dụ `13/12 · T12/2026 · Điện 1.500 → 1.538: 133.000 đ · Thu 500.000 đ · Còn 1.233.000 đ`.
4. Nút **Xem biên nhận** trên mỗi dòng lịch sử thu mở lại đúng tờ đó bất cứ lúc
   nào, kể cả sau khi tải lại trang.

Mục **Cách ghi sổ 12 tháng** trong tờ biên nhận hướng dẫn khách ghi sổ: ghi đơn
giá một lần, ghi chú khi thay đổi bất kỳ đơn giá nào, mỗi lần thu một dòng kèm chỉ số và số
dư, chủ trọ ký xác nhận.

**Lưu ý:** ảnh biên nhận/phiếu trong app là **bằng chứng thanh toán nội bộ**,
không phải hoá đơn tài chính hay chứng từ thuế chính thức. App không in, không
ký thay và không tự gửi Zalo — chủ trọ tự ghi vào sổ giấy và tự gửi ảnh khi cần.

## Chạy

```sh
python3 -m http.server 8766 --directory public
# mở http://localhost:8766
```

Trên iPhone: mở bằng Safari → Chia sẻ → Thêm vào màn hình chính.

## Test

```sh
npm install
npm test                 # test logic (vietqr, ledger, store)
npx playwright install chromium
npm run e2e              # smoke test trình duyệt, cần server đang chạy ở :8766
node tests/e2e/cash.mjs  # luồng thu tiền mặt + biên nhận giấy + offline PWA
```

## Giấy phép

Mã nguồn và tài liệu do tác giả Sổ Trọ viết được phát hành theo [MIT](LICENSE).
Thư viện và dữ liệu của bên thứ ba trong `public/vendor/` giữ nguyên giấy phép
của từng dự án.
