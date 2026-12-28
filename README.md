# Exploding Kittens trực tuyến

Game web tiếng Việt cho 2–10 người. Một dự án chứa server Rust/Axum, client Phaser 4.3.0 và phần thoại LiveKit Cloud. Chơi bằng tên khách, không cần tài khoản.

## Chạy trên máy

**Windows 64-bit** — Nhấp đúp `Meo-No.exe` để mở game trên trình duyệt mặc định. Chỉ cần file này để chơi với máy hoặc mở nhiều tab trên cùng máy. Giữ cửa sổ máy chủ mở khi chơi. Nếu trình duyệt không tự mở, dùng địa chỉ hiển thị trong cửa sổ đó. Nhấn Ctrl+C để dừng game. Bản này chỉ lắng nghe trên `127.0.0.1`. Nếu cần thoại, đặt `.env` cạnh file chạy và giữ riêng các khóa LiveKit.

### Chạy từ mã nguồn

Cần Node.js 22.12 trở lên, npm hiện đại và Rust stable. Trên Windows dùng Rust GNU, `rust.mjs` nhận WinLibs tại `%LOCALAPPDATA%\winlibs\mingw64\bin` nếu có. Máy dùng Rust MSVC cần bộ công cụ tương ứng.

```powershell
npm ci --include=optional
npm start
```

Mở [localhost trên cổng 8080](http://localhost:8080). Lần đầu có thể mất vài phút để tải thư viện và biên dịch. Nhấn Ctrl+C tại cửa sổ chạy server để dừng.

Để đóng gói lại file Windows, để trống `VITE_SERVER_URL`, chạy `npm run build` rồi `node rust.mjs build --release --locked --features portable`. Chép `target/release/meo-no.exe` ra thư mục mong muốn. Nội dung trong `dist` được nhúng vào file chạy lúc biên dịch.

Trên PC, giao diện tự lấp đầy cửa sổ. Nhấn biểu tượng bốn góc bên trái ô tên để bật hoặc tắt chế độ toàn màn hình. Nhấn Esc để thoát chế độ này.

1. Sửa tên, bấm **Tạo phòng** rồi nhấn mã phòng để sao chép. Bạn bè bấm **Vào phòng** và nhập 4 chữ số. **Chơi ngay** ghép vào một phòng công khai hoặc tạo phòng công khai mới.
2. Chủ phòng bật tắt bộ mở rộng, chọn sức chứa và có thể **Thêm máy**. Phòng mặc định có tối đa 10 ghế tính cả chủ và máy. Khi thay đổi cài đặt, khách phải xác nhận sẵn sàng lại.
3. Khách bấm **Sẵn sàng**, chủ bấm **Bắt đầu**. Thử một mình bằng cách thêm ít nhất một máy.
4. Chạm bài để đọc mô tả và chọn, chạm thêm lá để ghép bộ. Nhấn ảnh trong khung mô tả để xem lớn với tỉ lệ gốc. Đóng ảnh để tiếp tục với các lá đã chọn. Đồng hồ vẫn chạy khi xem ảnh. **Xem bài** mở danh sách khi nhiều lá che nhau. Chạm chồng bài bỏ để xem lại. Chạm avatar để xem trạng thái. Trên điện thoại, nhấn tiêu đề chat để mở rộng.
5. Mic mặc định tắt. Khi có ít nhất hai người trực tuyến, nhấn **Bật mic** để trò chuyện. Người bật loa sẽ tự nghe khi có người bật mic. Nút loa tắt cả tiếng hiệu ứng và giọng nói. Cài đặt cho phép đổi tên, chỉnh âm lượng hiệu ứng và rời phòng.
6. Trong ván, nhấn **Rời phòng** trên thanh trên cùng rồi xác nhận để về trang chủ. Nếu còn người khác trong phòng, máy sẽ chơi thay bạn. Chọn **Ở lại** để tiếp tục chơi.
7. Mở **Hướng dẫn** ở trang chủ hoặc **Luật chơi** trong cài đặt. Chọn bộ bài để tra cứu, chạm vào một lá để phóng to và dùng các mũi tên để xem các mẫu ảnh khác. Mục **Ghép bộ** có minh họa cho từng cách kết hợp bài.

## Triển khai

Dùng cùng mã nguồn ở thư mục gốc cho cả hai dịch vụ. Giữ 8 ảnh gốc đúng tên, kể cả dấu tiếng Việt, cùng thư mục với `package.json`. Không đưa `.env`, khóa riêng, thư mục kiểm thử tạm hoặc `sound-private` lên Git. Kiểm tra quyền sử dụng hình ảnh và thương hiệu trước khi công bố.

### Render

Tạo Blueprint từ [render.yaml](render.yaml) hoặc chọn Web Service với runtime Rust. Blueprint chọn gói Free tại Singapore. Lệnh build là `cargo build --release --locked`, lệnh khởi động là `./target/release/meo-no`. Server lắng nghe trên `0.0.0.0:$PORT`. Đường dẫn kiểm tra là `/health`, kết nối WebSocket qua `/ws`. Dùng **một instance** vì phòng, bài và chat nằm trong RAM. Khởi động lại hay deploy lại làm mất phòng. Khi mất mạng, người chơi có tối đa 60 giây sau khi server phát hiện ngắt kết nối để trở lại từ cùng tab. Đồng hồ vẫn chạy. Nếu quá hạn trong ván, máy nhận ghế đó.

Đặt các biến sau trong Environment của Render.

| Tên | Giá trị |
| --- | --- |
| `ALLOWED_ORIGINS` | Origin chính xác của client, ví dụ `https://ten-game.vercel.app`. Nhiều origin cách nhau bằng dấu phẩy. Không thêm dấu / cuối. |
| `LIVEKIT_URL` | Project URL dạng `wss://….livekit.cloud` |
| `LIVEKIT_API_KEY` | API key của cùng dự án LiveKit |
| `LIVEKIT_API_SECRET` | API secret của dự án, chỉ lưu phía server |

Nếu chưa dùng thoại, có thể tạo dịch vụ thủ công và bỏ ba biến LiveKit. Game và chat chữ vẫn hoạt động. Khi thử thoại cục bộ, sao chép [.env.example](.env.example) thành `.env`, bỏ dấu # cho ba biến LiveKit và điền trên máy. Khởi động lại server. Không chia sẻ secret trong chat hoặc dùng tiền tố VITE_ cho khóa.

### Vercel

Import cùng repository, giữ thư mục gốc. [vercel.json](vercel.json) chọn Vite, build bằng `npm run build` và xuất `dist`. Chỉ đặt biến công khai `VITE_SERVER_URL=https://ten-server.onrender.com`. Client tự chuyển sang wss và thêm /ws. Thay đổi biến này cần build lại client. Khi đã có domain chính thức, kiểm tra ALLOWED_ORIGINS trên Render. Có thể tạo project Vercel trước để biết domain rồi deploy lại khi có URL server.

Kiểm tra /health trả về ok, mở hai thiết bị qua HTTPS, vào cùng phòng và thử hai chiều bằng tai nghe. Chấp nhận quyền mic riêng trên từng thiết bị. Token do Rust ký, có hạn tham gia 60 giây, giới hạn theo phòng, cho phép nghe và phát mic. Không gửi API secret ra client. Mã phòng là cách mời nhanh, không phải cơ chế xác thực danh tính. Khi mở dịch vụ công cộng cần giám sát lưu lượng và quản lý nội dung chat.

### Tiết kiệm thời lượng LiveKit

- Triển khai cả server và client cùng phiên bản. Dùng ba biến LiveKit hiện có. Server cần truy cập HTTPS đến cùng tên miền với `LIVEKIT_URL` để gọi [RemoveParticipant](https://docs.livekit.io/reference/other/roomservice-api/#removeparticipant). Quyền quản trị chỉ dùng trên server.
- Vào phòng, chơi với máy hoặc chat chữ không tự mở thoại. Khi người cuối cùng tắt mic, các trình duyệt ngắt thoại. Nếu không có mic hoặc chỉ còn một kết nối thoại trong 35 giây, server cũng dọn phiên.
- Trình duyệt ngắt thoại sau 5 phút không nhấn phím hoặc chạm, kể cả khi chỉ đang nghe hoặc nói. Khi ẩn tab, trình duyệt ngừng báo trạng thái và hẹn ngắt sau 60 giây. Chạm lại để nghe khi có người đang nói. Muốn phát tiếng, bật lại mic.
- Trình duyệt đang mở gửi tín hiệu mỗi 20 giây. Khi mất tín hiệu 65 giây, mất kết nối game hoặc rời phòng, server yêu cầu LiveKit ngắt phiên. Việc ngắt thoại do không hoạt động không làm mất ghế chơi. Nếu gọi API thất bại cả 3 lần, kiểm tra nhật ký server và [mức sử dụng trên LiveKit Cloud](https://docs.livekit.io/deploy/admin/quotas-and-limits/).

## Luật và lựa chọn riêng của bản web

- [Hướng dẫn các lá của nhà phát hành](https://www.explodingkittens.com/pages/comprehensive-field-guide) và [luật Streaking Kittens](https://ek.explodingkittens.com/downloads/rules/Streaking_Kittens-Rules.pdf) được dùng để đối chiếu với bảng người dùng gửi. Khi có khác biệt, ưu tiên luật trong bảng, như Reverse chuyển lượt còn lại theo chiều mới và Bury gặp Imploding ngửa vẫn nổ.
- Bàn 2–5 người dùng một bộ cơ bản. Bàn 6–10 người dùng hai bộ cơ bản, chỉ thêm một bản mỗi bộ mở rộng được chọn. Đây là quy ước cho các ảnh hiện có, khác thành phần hộp [Party Pack](https://www.explodingkittens.com/collections/all/products/exploding-kittens-party-pack-edition). Mỗi người được chia 7 lá và 1 Defuse. Bàn 2–3 người chỉ giữ lại 2 Defuse dư trong chồng rút.
- Số bom ban đầu bằng số người trừ 1, tăng 1 khi có Streaking. Với Imploding, từ 3 người trở lên thay một bom thường bằng Imploding. Bàn 2 người thêm riêng Imploding. Tower dùng kho 6 lá. Barking dùng luật gỡ hoặc nổ. Có thể dùng bộ năm lá khác tên để lấy bài từ chồng bỏ trước khi đánh bộ đó. Không dùng Streaking hoặc Exploding làm combo.
- Đầu lượt của bạn, bàn đấu hiện thông báo kèm tiếng mèo và tiêu đề tab cũng đổi. Khi phải đi nhiều lượt liên tiếp, thông báo ghi số lượt còn lại. Nút loa và thanh âm lượng hiệu ứng áp dụng cho âm báo này.
- Khi cần gỡ Exploding Kitten, hình lá bom hiện phía trên hai nút. Chọn **Dùng Defuse** để gỡ và đặt lại bom. Chọn **Không dùng · Bị loại** sẽ khiến bạn nổ ngay. Nếu Streaking Kitten còn giữ được bom, chỉ bạn thấy lá vừa nhận và không cần dùng Defuse.
- Mỗi bước hợp lệ mở 30 giây mới. Nhiều người cùng phản hồi Nope dùng chung một cửa sổ 30 giây. Đánh Nope tiếp mở lại thời gian, bấm bỏ qua không kéo dài thời gian của người khác. NOW dùng được ngoài lượt trong lúc bàn đang chờ hành động thông thường. Không chen vào khi có người đang xử lý một lựa chọn riêng.
- Hết giờ tại lượt thường sẽ rút bài. Nếu phải chọn, máy giữ nguyên thứ tự tương lai, tự dùng Defuse khi có, chọn ngẫu nhiên vị trí giấu hoặc lá phải đưa, lấy mục tiêu hợp lệ đầu tiên, gọi Defuse khi dùng bộ ba, bỏ qua nếu đang chờ Nope. Chọn bài ở client không tự gia hạn giờ.
- Âm thanh trong public là hiệu ứng mới tạo bằng Sound. Tiếng meo được cắt ngắn, tiếng lá bài được dùng ở nhiều tốc độ. Không có nhạc hoặc bản thu gốc của trò chơi. Font Roboto Condensed đi kèm [giấy phép OFL](public/OFL.txt).

## Kiểm thử

- `npm test` chạy kiểm thử Rust, build server và thử 11 WebSocket trên cổng 18321 với khóa LiveKit giả. Nếu dùng `ALLOWED_ORIGINS` trong .env cục bộ, bỏ biến này trong môi trường kiểm thử WebSocket không trình duyệt.
- Trong PowerShell, `$env:WAIT_VOICE='1'; node tests/rooms.mjs` thử tab treo trong 65 giây với API LiveKit giả. Khi đang chạy bản build ở cổng 8080, `node tests/voice.mjs` kiểm tra bật tắt và hết hạn thoại bằng SDK giả trong Chrome.
- Trong PowerShell, `$env:WAIT_TIMER='1'; node tests/rooms.mjs` đo hết giờ thực tế sau khi đã build Rust.
- Khi server và client đang chạy ở cổng 8080, `npm run test:browser` kiểm tra Chrome máy tính và giả lập cảm ứng, đổi tên, tạo phòng, vào phòng, chọn bài, rút, kết nối lại và chat. Cần Google Chrome.
- `node tests/turns.mjs` kiểm tra thông báo lượt, tắt âm, hình lá bom và hai lựa chọn Defuse trên PC và điện thoại. Có thể đặt biến `TEST_URL` nếu chạy ở cổng khác.
- `npm run test:responsive` kiểm tra kích thước hiển thị, nút toàn màn hình và vị trí các thành phần trên Chrome ở trang chủ, phòng chờ và bàn 10 người.
- `node rust.mjs clippy --all-targets` kiểm tra mã Rust. `npm run build` tạo WebP từ các ảnh nguồn, tạo bundle tách riêng Phaser và LiveKit.
- Sau khi build, `node tests/art.mjs` so sánh từng vùng ảnh của 111 lá với dữ liệu RGB gốc. Ảnh bài dùng WebP lossless. Phaser vẽ tên và viền riêng, điều chỉnh độ phân giải theo mật độ điểm ảnh với giới hạn 10 triệu điểm ảnh cho canvas.

Tài liệu kỹ thuật tham khảo gồm [WebSocket trên Render](https://render.com/docs/websocket), [Vite trên Vercel](https://vercel.com/docs/frameworks/frontend/vite), [quyền và token LiveKit](https://docs.livekit.io/frontends/reference/tokens-grants/) và [Phaser Scenes](https://docs.phaser.io/phaser/concepts/scenes).

