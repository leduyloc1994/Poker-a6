# ♠️ Poker Bạn Bè Online (Multiplayer tối đa 8 người)

Ứng dụng phòng chơi Poker Tournament nội bộ cho nhóm bạn tối đa **8 người chơi thật cùng lúc** (điện thoại hoặc máy tính), kết nối real-time qua **Node.js + Socket.IO**.

## Tính năng nổi bật
- **Chơi chung 8 người thật (Real-time)**: Chia bài bí mật từ server (không ai xem trộm được bài nhau), đồng bộ lượt đánh, tự động reconnect nếu lỡ F5 hoặc rớt mạng.
- **Tạo phòng & Mời bạn bằng 1 link**: Host tạo phòng, bấm **Copy Link Mời** gửi vào nhóm Zalo/Messenger — bạn bè bấm vào là tự điền mã phòng, chỉnh Chibi và vào ngồi ngay.
- **Tùy chỉnh trước trận**: Lệ phí (50k, 100k, 200k, 500k hoặc tự nhập), chip khởi điểm bằng nhau, cơ cấu tăng Blind cộng dồn mỗi vòng, hỗ trợ thêm Bot nếu thiếu tay.
- **Luật chia thưởng chuẩn**: Hạng 1 thắng hết, Hạng 2 huề tiền (`0đ`), Hạng 3+ thua lệ phí; thành viên trong hội không tham gia giải đó được ghi nhận `0đ`.
- **Chat & Ném Icon Real-time**: Chat trực tiếp, câu khịa nhanh, quăng bom 💣 / quăng shit 💩 / cà chua 🍅 bay thẳng sang avatar đối thủ đồng bộ trên cả 8 màn hình kèm âm thanh.
- **Sổ lịch sử & Gợi ý chuyển khoản tất toán**: Lưu vĩnh viễn trên server (`data/ledger.json`), thống kê số lần thắng/huề/thua, tổng tiền âm/dương và gợi ý ai chuyển khoản cho ai cuối buổi (hỗ trợ xuất CSV).

---

## Cách 1: Đưa lên mạng MIỄN PHÍ trong 3 phút (Render.com) — Khuyên dùng
Để 8 người ở bất cứ đâu đều mở link trên điện thoại chơi chung được:
1. Giải nén thư mục này và đẩy lên một repository **GitHub** (Private hay Public đều được).
2. Đăng nhập [render.com](https://render.com) → chọn **New +** → **Web Service** → nối với repo GitHub vừa tạo.
3. Giữ nguyên cấu hình mặc định:
   - **Runtime**: `Node`
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
   - **Instance Type**: `Free`
4. Bấm **Create Web Service**. Đợi ~1 phút sẽ có link `https://ten-app-cua-ban.onrender.com` → gửi link cho cả hội vào chiến!

> **Lưu ý trên gói Free của Render:** Khi server ngủ sau 15 phút không có người chơi, file `data/ledger.json` có thể bị reset nếu không gắn Disk. Nếu muốn giữ sổ nợ lâu dài, bạn có thể bấm nút **Xuất CSV / Backup JSON** ở tab Lịch sử cuối mỗi buổi chơi, hoặc chạy trên VPS / máy cá nhân (Cách 2).

---

## Cách 2: Chạy ngay trên máy tính cá nhân (Windows / Mac)
1. Cài [Node.js](https://nodejs.org) (bản LTS 18+).
2. Mở Terminal / Command Prompt trong thư mục này và chạy:
   ```bash
   npm install
   npm start
   ```
3. Mở trình duyệt vào `http://localhost:3000`.
4. **Muốn bạn bè ở xa vào chung máy bạn**: Mở thêm 1 cửa sổ Terminal và chạy Cloudflare Tunnel miễn phí (không cần tạo tài khoản):
   ```bash
   npx cloudflared tunnel --url http://localhost:3000
   ```
   Copy đường link `https://....trycloudflare.com` hiện ra và gửi cho hội bạn!
