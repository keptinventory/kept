---
title: Webhook nhãn
description: "Gửi nhãn đến một dịch vụ in của riêng bạn thay vì in trong trình duyệt: cách thiết lập, Kept gửi gì, cách ký và in qua API."
---

Một **webhook nhãn** làm cho **In** trên một nhãn gửi nhãn đó đến một địa chỉ do bạn vận hành, chẳng hạn cầu nối in, một dịch vụ nhỏ đứng trước máy in hoặc một tự động hóa trong n8n. Kept không tự giao tiếp với máy in và không vẽ nhãn: nó gửi dữ liệu của nhãn, còn bộ nhận của bạn quyết định bố cục và máy in.

Một địa điểm có tối đa một webhook. Khi đã có, **In** trên nhãn không còn mở hộp thoại in của trình duyệt: nó hỏi số bản sao và gửi nhãn đến webhook. **Thay vào đó, in trong trình duyệt** trong cùng hộp thoại vẫn cho cách cũ. Không có webhook nhãn thì mọi thứ không đổi.

Tùy chọn: chỉ khi bạn muốn nhãn được in bởi thứ khác ngoài trình duyệt.

## Thiết lập

Chủ sở hữu hoặc quản trị viên của địa điểm: **Cài đặt địa điểm → Webhook nhãn**, rồi **Thiết lập webhook**.

| Trường | Là gì |
|---|---|
| **Địa chỉ webhook** | Bắt buộc. Nơi Kept gửi nhãn, như `https://labels.example.com/print`. `http` hoặc `https`, tối đa 500 ký tự, không có `#fragment`. |
| **Tên tiêu đề** | Tùy chọn. Tiêu đề mang mã bí mật, như `Authorization`. Chữ cái, chữ số và dấu gạch ngang, bắt đầu bằng một chữ cái. Không phải tên mà HTTP hoặc chính Kept sử dụng, như `Host`, `Cookie`, `Content-*`, `Proxy-*` hay `Kept-*`. |
| **Mã bí mật** | Tùy chọn. Được gửi trong tiêu đề ở trên và dùng để ký mọi yêu cầu. Ký tự in được, tối đa 512; khoảng trắng chỉ ở giữa, không ở đầu hoặc cuối. Với tiêu đề `Authorization`, hãy nhập toàn bộ giá trị, ví dụ `Bearer abc123`. |
| **Tham số** | Tùy chọn. Tối đa 20 cặp tên và giá trị, gửi kèm mỗi yêu cầu dưới dạng `params`: tên máy in, khổ nhãn, bất cứ thứ gì bộ nhận của bạn cần. Tên gồm chữ cái, chữ số và `_ . -`; một giá trị dài tối đa 200 ký tự. |

**Kiểm tra webhook** gửi một nhãn mẫu đến địa chỉ đã lưu và hiển thị trạng thái mà bộ nhận phản hồi. Mẫu là một yêu cầu `label.print` thật với dữ liệu bịa («Cordless drill» trong «Home»). Nó được đánh dấu là bản kiểm tra: `"test": true` trong phần thân và tiêu đề `Kept-Test: true`, còn một lần in thật có `"test": false` và không có tiêu đề đó. Bộ nhận không xem dấu này sẽ không phân biệt được nó với một lần in, nên **nó có thể in nhãn thật**. Tối đa sáu lần kiểm tra mỗi phút.

## Chữ ký và xác thực là tùy chọn

Chỉ địa chỉ là bắt buộc. Kept gửi gì tùy vào những gì bạn đã điền:

| Tên tiêu đề | Mã bí mật | Kept gửi |
|---|---|---|
| có | có | Mã bí mật trong tiêu đề đó, và `Kept-Signature` |
| trống | có | Chỉ `Kept-Signature` |
| có | trống | Không gửi thêm gì: tiêu đề không có mã bí mật không bao giờ được gửi |
| trống | trống | Không gửi thêm gì |

Không có mã bí mật, yêu cầu được gửi đi **không chữ ký và không có bất kỳ xác thực nào**, và trang cài đặt cho biết điều đó. Ai biết địa chỉ khi đó có thể gửi dữ liệu đến; vì vậy hãy dùng mã bí mật, trừ khi bộ nhận nằm trên mạng chỉ mình bạn truy cập được.

Nếu địa chỉ bắt đầu bằng `http://`, mã bí mật đi qua mạng dưới dạng văn bản thuần và trang cài đặt sẽ cảnh báo bạn. Hãy dùng địa chỉ `https://` khi bộ nhận hỗ trợ.

`Kept-Signature` được kiểm tra như của [mọi webhook](/vi/users/webhooks/#kiểm-tra-chữ-ký): `t=<giây Unix>,v1=<HMAC-SHA256 của "<t>.<body>">`. Mỗi yêu cầu còn mang `Content-Type: application/json`, `Kept-Event: label.print` và một id `Kept-Delivery` giống nhau cho một yêu cầu gửi với cùng `Idempotency-Key` và mới cho mọi lần gửi khác, để bộ nhận đã nhận một lần giao rồi có thể bỏ qua lần lặp của nó.

Mã bí mật được lưu dưới dạng niêm phong, không bao giờ hiển thị lại và không bao giờ ghi vào nhật ký hay lịch sử hoạt động. Để trống trường để giữ mã bí mật đã lưu, hoặc **Xóa mã bí mật** để xóa nó.

**Đổi địa chỉ hoặc tên tiêu đề sẽ xóa mã bí mật đã lưu**, trừ khi bạn nhập mã mới cùng lúc. Mã bí mật không bao giờ được gửi đến bộ nhận khác với bộ nhận bạn đã đưa nó cho.

## Kept gửi gì

Một POST cho mỗi lần in, dạng JSON. Một đồ vật và một vật chứa có cùng dạng, vật chứa có thêm `details.contents`; một địa điểm có `details` riêng.

| Trường | Ý nghĩa |
|---|---|
| `event` | Luôn là `label.print` |
| `kind` | `thing`, `container` hoặc `place` |
| `id` | id của đồ vật hoặc địa điểm |
| `short_code` | [ID ngắn](/vi/users/short-ids/) của nó, như `K7D2QX` |
| `label_url` | Thứ mã QR của nhãn mở ra: `<địa chỉ Kept của bạn>/l/<short_code>` |
| `url` | Trang của đồ vật hoặc địa điểm trong Kept |
| `own_codes` | Các mã riêng của bạn trên đó, theo thứ tự bảng chữ cái; trống nếu không có |
| `name` | Tên của nó |
| `path` | Nó ở đâu: tên địa điểm trước, rồi các nơi và vật chứa phía trên nó. Luôn được gửi, dù **In vị trí** đang bật hay tắt; mẫu của bạn quyết định có in hay không |
| `location` | `id` và `name` của địa điểm |
| `copies` | In bao nhiêu bản, từ 1 đến 99 |
| `params` | Các tham số bạn đã đặt, nguyên trạng; `{}` nếu không có |
| `sent_at` | Lúc Kept gửi, ISO 8601 theo UTC |
| `test` | `true` ở mẫu mà **Kiểm tra webhook** gửi, `false` ở mọi lần in thật |
| `quantity` | Chỉ đồ vật và vật chứa |
| `details` | Xem bên dưới |

`details` của một **đồ vật** hoặc **vật chứa**: `type`, `brand`, `model`, `serial` và `condition` (văn bản hoặc `null`), `lifecycle` (như `in_use`), `container` (`true` với vật chứa), `tags` (tên) và `purchase`, là `null` hoặc chỉ chứa `purchased_on` (một ngày hoặc `null`). **Vật chứa** còn có `contents`, số đồ vật nằm trực tiếp trong nó. `details` của một **địa điểm**: `place_kind`, `children` (các nơi con trực tiếp) và `things` (đồ vật nằm trực tiếp ở đó).

**Những gì không bao giờ được gửi:** ghi chú, giá, biên lai và tệp, ảnh, và bất cứ thứ gì của đồ vật không được liệt kê ở đây. Kept chọn các trường từ một danh sách cố định; nó không chuyển tiếp bản ghi.

Một đồ vật:

```json
{
  "event": "label.print",
  "kind": "thing",
  "id": "0190f3a2-5b7c-7d10-9e21-3c4d5e6f7a8b",
  "short_code": "K7D2QX",
  "label_url": "https://kept.example.invalid/l/K7D2QX",
  "url": "https://kept.example.invalid/t/K7D2QX",
  "own_codes": ["G-03"],
  "name": "Cordless drill",
  "path": ["Home", "Garage", "Shelf 2"],
  "location": { "id": "0190f3a2-0000-7000-8000-000000000001", "name": "Home" },
  "quantity": 1,
  "copies": 1,
  "details": {
    "type": "Power tool",
    "brand": "ExampleBrand",
    "model": "X200",
    "serial": "SN-0000-EXAMPLE",
    "lifecycle": "in_use",
    "condition": "good",
    "container": false,
    "tags": ["tools"],
    "purchase": { "purchased_on": "2026-01-15" }
  },
  "params": { "printer": "garage" },
  "sent_at": "2026-12-02T09:30:00.000Z",
  "test": false
}
```

Một vật chứa (một hộp, một tủ ngăn kéo) có `"kind": "container"`, `"container": true` và thêm một trường trong `details`:

```json
{
  "event": "label.print",
  "kind": "container",
  "id": "0190f3a2-6c1d-7e22-8a33-4d5e6f7a8b9c",
  "short_code": "M4PH8N",
  "label_url": "https://kept.example.invalid/l/M4PH8N",
  "url": "https://kept.example.invalid/t/M4PH8N",
  "own_codes": [],
  "name": "Winter clothes",
  "path": ["Home", "Attic"],
  "location": { "id": "0190f3a2-0000-7000-8000-000000000001", "name": "Home" },
  "quantity": 1,
  "copies": 2,
  "details": {
    "type": "Box",
    "brand": null,
    "model": null,
    "serial": null,
    "lifecycle": "in_use",
    "condition": null,
    "container": true,
    "tags": [],
    "purchase": null,
    "contents": 12
  },
  "params": {},
  "sent_at": "2026-12-02T09:31:10.000Z",
  "test": false
}
```

Một địa điểm:

```json
{
  "event": "label.print",
  "kind": "place",
  "id": "0190f3a2-7d2e-7f33-9b44-5e6f7a8b9c0d",
  "short_code": "R9WT3C",
  "label_url": "https://kept.example.invalid/l/R9WT3C",
  "url": "https://kept.example.invalid/p/R9WT3C",
  "own_codes": [],
  "name": "Shelf 2",
  "path": ["Home", "Garage"],
  "location": { "id": "0190f3a2-0000-7000-8000-000000000001", "name": "Home" },
  "copies": 1,
  "details": { "place_kind": "shelf", "children": 0, "things": 14 },
  "params": {},
  "sent_at": "2026-12-02T09:32:05.000Z",
  "test": false
}
```

## In

**In** trên một nhãn (nhãn của đồ vật hoặc vật chứa, nhãn của một nơi, một hộp chuyển nhà) mở **In nhãn**. Chọn số bản sao, từ 1 đến 99, rồi **In**. Kept gửi nhãn và hộp thoại đóng lại kèm một thông báo; nếu có sự cố, nó vẫn mở, nói rõ là gì và đề nghị **Thử lại**. Mọi người được phép in nhãn trong địa điểm đều dùng được. Mô-đun nhãn phải được bật.

- **Bộ nhận của bạn trả lời 2xx.** Nhãn được tính là đã in, giống như **Đã in xong?** với một tờ: lần đầu được giữ lại.
- **Mọi trường hợp khác.** Bị từ chối, chuyển hướng (Kept không đi theo chuyển hướng), không phản hồi trong 10 giây hoặc địa chỉ không truy cập được sẽ hiển thị là «Máy in không nhận nhãn», kèm trạng thái bộ nhận của bạn đã trả lời nếu có. Kept không bao giờ hiển thị điều bộ nhận đã viết lại. Nhãn vẫn chưa in.
- **Không thử lại.** Kept gửi một lần cho mỗi lần nhấn. Một lần in thất bại không được xếp hàng; hãy nhấn **Thử lại**.
- **Giới hạn.** Tối đa 30 lần in mỗi phút cho mỗi địa điểm.
- **Một nhãn chưa có ID ngắn** (đang được tạo) không gửi được. Hãy thử lại sau giây lát.

Mỗi lần in, cũng như việc thiết lập, đổi và xóa webhook, đều có trong lịch sử hoạt động: đã in gì, bao nhiêu bản và có thành công không, không bao giờ có địa chỉ, tham số hay mã bí mật.

## In qua API

Một token cá nhân có quyền ghi có thể in mà không cần ứng dụng. Tạo một token trong **Cài đặt → Kết nối**; lệnh gọi cần id của địa điểm:

```
POST /api/v1/locations/<location id>/label-webhook/print
Authorization: Bearer kpt_…
Idempotency-Key: print-drill-1
Content-Type: application/json

{ "target": { "kind": "thing", "id": "<thing id>" }, "copies": 2 }
```

`kind` là `thing` (vật chứa cũng là một đồ vật) hoặc `place`; `copies` là tùy chọn, từ 1 đến 99, mặc định 1. Phản hồi là `{"ok": true, "status": 200}`, trong đó `status` là điều bộ nhận của bạn đã trả lời. Nếu nhãn đã được gửi đi nhưng Kept không ghi được dòng lịch sử, phản hồi có thêm `"auditRecorded": false`; nhãn đã được gửi, và lặp lại với cùng khóa sẽ gửi lần nữa, với cùng `Kept-Delivery`.

Hãy gửi một `Idempotency-Key`: một lần lặp lại cùng yêu cầu với cùng khóa, sau khi lần đầu đã được trả lời, được trả lời từ lần đầu, kèm `Idempotent-Replayed: true`, và không gửi nhãn thứ hai cũng không ghi dòng lịch sử thứ hai ([tính idempotent](/developers/api/#idempotency)). Một lần lặp đến khi lần đầu còn đang chờ bộ nhận của bạn có thể gửi nhãn thứ hai; cả hai lần gửi mang cùng `Kept-Delivery`, nên bộ nhận bỏ qua lần giao đã nhận sẽ chỉ in một lần. Không có khóa thì mỗi lệnh gọi đều in, mỗi lần với `Kept-Delivery` riêng.

| Phản hồi | Nghĩa là |
|---|---|
| `403` | Người dùng của token không được in nhãn trong địa điểm này (không có `labels.use`) |
| `404` | Địa điểm không có webhook nhãn, hoặc đồ vật hay nơi đó không phải thứ bạn thấy được |
| `409 conflict` | Không dùng được webhook đã lưu: nó không còn khớp với bản sao niêm phong, hoặc máy chủ này không mở được nó. Chủ sở hữu hoặc quản trị viên lưu lại trong ứng dụng, hoặc xóa nó |
| `409 label_code_pending` | Nhãn chưa có ID ngắn |
| `429` | Hơn 30 lần in mỗi phút trong địa điểm này |
| `502 webhook_failed` | Bộ nhận không nhận. `reason` là `timeout`, `network`, `private_address`, `redirect_refused` hoặc `http_<status>` |

Token không thể đọc hay đổi cài đặt của webhook: việc đó do chủ sở hữu hoặc quản trị viên làm trong ứng dụng.

## Địa chỉ trên mạng của riêng bạn

Kept từ chối gửi đến các địa chỉ riêng tư (như `192.168.x.x`). Với bộ nhận trên mạng của riêng bạn, quản trị viên thể hiện cho phép chúng trong **Quản trị → Đăng ký** (**Cho phép địa chỉ riêng tư**). Cùng công tắc đó cho phép một nhà cung cấp AI, một nhập Homebox, một đăng nhập OIDC và mọi webhook khác tiếp cận mạng đó, vì vậy hãy bật nó biết ai có thể thêm những thứ đó. Xem [mô hình bảo mật](/vi/admin/security-model/#yêu-cầu-đi-ra-ssrf).

## Nếu có gì đó không ổn

- **«Cần lưu lại các thiết lập đã lưu».** Không đọc được webhook đã lưu: dòng của nó bị đổi bên ngoài Kept, hoặc máy chủ này không mở được nó, điều xảy ra sau khi khôi phục cơ sở dữ liệu mà không có khóa bí mật (`KEPT_SECRET_KEY`) và khi khóa đó bị mất hoặc bị đổi. Việc gửi dừng lại và **In** quay về cách in của trình duyệt, cho đến khi chủ sở hữu hoặc quản trị viên mở **Cài đặt địa điểm → Webhook nhãn** và chọn **Lưu lại webhook** hoặc **Xóa webhook**. Mã bí mật đã lưu và các tham số không được giữ lại: hãy nhập lại.
- **Kept từ chối địa chỉ vì đó là địa chỉ riêng tư.** Xem ở trên.
- **Kiểm tra chạy được, in thì không.** Một lần in gửi dữ liệu của một đồ vật thật: tìm trong nhật ký của bộ nhận id trong `Kept-Delivery`.
