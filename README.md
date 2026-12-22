# LiveKit Voice Agent

Demo trên web. Trình duyệt gửi audio qua LiveKit WebRTC. Agent Python dùng LiveKit Inference để trả lời bằng tiếng Việt. Flask cấp token ngắn hạn, giới hạn mỗi khách trong một phòng riêng.

## Chuẩn bị

Tạo project tại [LiveKit Cloud](https://cloud.livekit.io). Lấy WebSocket URL, API key và API secret trong phần Settings của project. LiveKit Inference cần project có quyền dùng model `openai/gpt-realtime-2.1`.

```powershell
if (-not (Test-Path .env.local)) { Copy-Item .env.example .env.local }
npm.cmd ci
uv venv
uv pip install -r requirements.txt
```

Điền ba giá trị vào `.env.local`.

## Chạy

Terminal 1, chạy agent:

```powershell
.\.venv\Scripts\python.exe agent.py dev
```

Terminal 2, chạy web:

```powershell
.\.venv\Scripts\python.exe app.py
```

Mở [http://127.0.0.1:8765](http://127.0.0.1:8765), bấm **Bắt đầu nói chuyện**, cấp quyền mic. Chọn **Ngôn ngữ nói của trợ lý** trước hoặc trong phiên. Khi đổi trong phiên, trợ lý dùng ngôn ngữ đã chọn từ lượt trả lời tiếp theo. Bấm **Kết thúc** để rời phòng và nhả mic.

Panel bên phải hiển thị lời thoại của bạn và trợ lý. Chọn **Tiếng Việt** hoặc **English** để dịch từng câu đã hoàn tất. Tab **Tóm tắt** dùng ngôn ngữ vừa chọn và có thể cập nhật khi có lời thoại mới. Phụ đề và tóm tắt vẫn xem được sau khi kết thúc, cho đến khi bắt đầu phiên mới hoặc tải lại trang.

Nếu web hiện **Đang chờ trợ lý**, kiểm tra terminal của agent và xác nhận cả hai tiến trình dùng cùng project LiveKit Cloud.

## Kiểm tra token

```powershell
.\.venv\Scripts\python.exe -m unittest -v
```
