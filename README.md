# Sổ Trọ (web)

PWA quản lý phòng trọ: chụp công tơ điện, lập phiếu thu kèm mã VietQR, gửi ảnh
qua Zalo, ghi thu tiền, theo dõi công nợ. Dữ liệu lưu trên máy (localStorage),
sao lưu/khôi phục bằng tệp JSON. Không cần máy chủ.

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
```
