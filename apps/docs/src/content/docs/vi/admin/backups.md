---
title: Sao lưu
description: Các ảnh chụp nhanh restic mã hóa mỗi đêm của cơ sở dữ liệu, các tệp và một bản sao dễ đọc, đến một đĩa khác, một bucket S3 hoặc một máy chủ SFTP.
sidebar:
  order: 1
---

Mỗi đêm Kept lấy một **ảnh chụp nhanh restic**: mã hóa bằng mật khẩu bạn chọn,
loại bỏ trùng lặp (một đêm không có gì mới gần như không thêm gì), và gửi đến một nơi không phải là
ổ đĩa của chính máy chủ.

## Những gì một ảnh chụp nhanh giữ

- **Cơ sở dữ liệu**, được xuất ra từ một thời điểm nhất quán, với một bản kê khai của số hàng của mọi bảng
  và một bản tóm tắt của dữ liệu của nó, để một lần khôi phục có thể chứng minh nó đã đưa về chính xác những gì đã có.
- **Các tệp** (ảnh, hóa đơn, tài liệu), khi chúng được lưu trên ổ đĩa của máy chủ. Với
  lưu trữ tệp S3 thì không: xem [dưới đây](#khi-các-tệp-ở-trong-s3).
- **Một bản sao dễ đọc của mọi địa điểm**: các trang web, bảng tính, ảnh thu nhỏ và hóa đơn mở
  trong trình duyệt với chỉ restic. Xem
  [đọc danh mục đồ vật của bạn chỉ với restic](/vi/admin/read-with-restic/).

**Các khóa không** nằm trong bản sao lưu. Giữ [bộ khôi phục](/vi/admin/recovery-kit/) ở nơi khác.

## Nó có thể đi đến đâu

| Đích | Những gì bạn cung cấp | Kho lưu trữ restic |
|---|---|---|
| Một thư mục: một đĩa khác, hoặc một chia sẻ NAS gắn trên máy chủ | đường dẫn của nó, bên ngoài `KEPT_DATA_DIR` | `<directory>/restic` |
| Một bucket tương thích S3: AWS, hoặc điểm cuối S3 của một nhà cung cấp khác | điểm cuối, vùng, bucket, tiền tố và các khóa | `restic/` trong tiền tố |
| Một máy chủ SFTP | máy chủ, cổng, người dùng, đường dẫn, khóa máy chủ của nó, và một khóa riêng | đường dẫn bạn cung cấp |

Thiết lập một đích. Nên chọn một máy khác hoặc một nơi khác: một thư mục trên cùng một ổ đĩa với dữ
liệu của Kept bị từ chối, và trang trạng thái cảnh báo khi đích chia sẻ một ổ đĩa với nó. Điểm cuối S3 của Cloudflare R2
đã được dùng với Kept; điểm cuối của Backblaze B2 dự kiến sẽ hoạt động nhưng chưa được kiểm tra. SFTP ghim khóa máy chủ và chỉ kết nối nếu nó khớp.

## Bật lên

Mọi thứ được thiết lập trong **Quản trị → Sao lưu**, bởi một quản trị viên máy chủ, qua HTTPS, sau khi
xác nhận [bộ khôi phục](/vi/admin/recovery-kit/):

1. **Chọn nơi bản sao lưu được gửi đến** và điền các trường của nó.
2. **Đặt mật khẩu**, ít nhất 12 ký tự. **Không mật khẩu, không sao lưu:** Kept không bao giờ ghi một
   bản sao lưu chưa được mã hóa. Nếu mất mật khẩu, bản sao lưu sẽ không thể đọc được, đó là lý do mật
   khẩu nằm trong bộ khôi phục.
3. **Lưu.** Bản sao lưu chạy mỗi đêm vào giờ được hiển thị (UTC).
4. **Kiểm tra**: Kept mở kho lưu trữ bằng mật khẩu đã lưu, hoặc đề nghị tạo nó. Một đích không phản
   hồi trong 45 giây sẽ được báo, kèm lý do ("Không kết nối được tới nó", "Sai mật khẩu"). **Chạy
   ngay** chạy một bản sao lưu lập tức.

**Một bucket hoặc SFTP không cần gì thêm khi Docker Compose dùng `compose.yaml` của 1.14.9; Helm không cần gì.** Một thư mục cần ổ đĩa
đó được gắn vào container trước (bên dưới), vì Kept chỉ có thể ghi ở nơi container nhìn thấy.

### Trang này giữ những gì, và ai thấy nó

- Các cài đặt được lưu trong cơ sở dữ liệu của Kept. Mật khẩu, khóa bí mật của bucket và khóa riêng
  SFTP được **mã hóa bằng khóa bí mật của Kept** trước khi được lưu, và không bao giờ được gửi trở
  lại trình duyệt: trang hiển thị "Đã lưu, không hiển thị lại nữa" và một nút Thay thế.
- Chúng không bao giờ được ghi vào nhật ký, và nhật ký kiểm toán ghi lại rằng một bí mật đã thay
  đổi, không bao giờ ghi giá trị của nó. Như mọi bí mật trong Kept, bản sao lưu cơ sở dữ liệu vẫn giữ
  chúng ở dạng mã hóa.
- Chỉ quản trị viên máy chủ mới có thể mở trang hoặc thay đổi bất cứ điều gì trên đó. Kiểm tra bị
  giới hạn ở 10 lần thử trong 10 phút cho mỗi quản trị viên.
- Một thay đổi làm cho bộ khôi phục đã tải xuống trở nên lỗi thời: hãy tải lại nó.

### Do máy chủ thiết lập thay thế

Một biến môi trường ưu tiên hơn trang này và hiển thị ở đó là "Được đặt bởi môi trường của máy chủ",
chỉ đọc, để một người vận hành có thể cố định một trường trong phần triển khai: `KEPT_BACKUP_DIR`,
`KEPT_BACKUP_S3_*` hoặc `KEPT_BACKUP_SFTP*` cố định đích, `KEPT_BACKUP_PASSWORD` cố định mật khẩu,
`KEPT_BACKUP_TIME` và `KEPT_BACKUP_KEEP_*` cố định các trường của riêng chúng. Một bản cài đặt thiết
lập chúng vẫn hoạt động như trước. Xem [tài liệu tham khảo cấu hình](/vi/reference/configuration/).

### Đăng nhập của chủ sở hữu

Một bản sao lưu xuất mọi bảng, nên nó chạy với tư cách là chủ sở hữu cơ sở dữ liệu: tiến trình chạy
các công việc nền của Kept cần `KEPT_OWNER_DATABASE_URL`.

- **Docker Compose:** từ 1.14.9, `compose.yaml` cấp cho dịch vụ `kept` đăng nhập của chủ sở hữu,
  mật khẩu của nó được đọc từ volume `kept-owner` ở chế độ chỉ đọc. Với một `compose.yaml` cũ hơn, hãy tải về tệp
  của phiên bản này ([nâng cấp](/vi/admin/upgrades/)); một `compose.override.yaml` đã thêm đăng nhập
  này vẫn hoạt động và có thể bỏ đi.
  Một bản cài đặt từ trước 1.13.0 giữ `KEPT_DB_OWNER_PASSWORD` trong `.env` thì có mật khẩu đó trong URL, nên nó nằm trong môi trường của container `kept` (`docker inspect` hiển thị nó).
- **Helm:** `backup.enabled` (bật theo mặc định) cấp nó cho pod chạy các công việc.
- **Proxmox VE:** bản cài đặt cấp nó cho Kept. **Unraid:** chưa được thiết lập, nên hãy sao lưu thư mục
  appdata ([cài đặt trên Unraid](/vi/install/unraid/#sao-lưu)).
- Nếu không có nó, Quản trị → Sao lưu báo "Chưa thể chạy sao lưu" và **Chạy ngay** phải chờ; một bản
  sao lưu vẫn được thiết lập dù vậy sẽ thành một cảnh báo cho quản trị viên mỗi đêm, không phải một
  khoảng trống im lặng.

### Một đích thư mục

Gắn ổ đĩa vào cả `kept` và `migrate` (dịch vụ lấy ảnh chụp nhanh trước khi nâng cấp), bằng một
`compose.override.yaml` bên cạnh `compose.yaml`:

```yaml
services:
  kept:
    volumes:
      - /mnt/backup/kept:/backups
  migrate:
    volumes:
      - /mnt/backup/kept:/backups
```

Sau đó chọn **Thư mục** với đường dẫn `/backups`. Thư mục phải thuộc về người dùng của Kept:

```sh
sudo mkdir -p /mnt/backup/kept
sudo chown 10001:10001 /mnt/backup/kept
sudo chmod 700 /mnt/backup/kept
```

Với Helm, `backup.persistence` cấp cho nó một volume tại `/backups`.

### Home Assistant

[Ứng dụng Home Assistant](/vi/install/home-assistant/) không chạy các bản sao lưu riêng của Kept: các
bản sao lưu của Home Assistant giữ cơ sở dữ liệu, các tệp và các khóa của Kept. Quản trị → Sao lưu
nói điều đó ở đó, và không đưa ra cài đặt nào.

## Khi nào và trong bao lâu

- **Khi nào:** mỗi đêm vào giờ được đặt trong Quản trị → Sao lưu, `HH:MM` theo UTC (mặc định `02:30`).
  Một giờ mới có hiệu lực từ đêm tới, không cần khởi động lại; thay vào đó, `KEPT_BACKUP_TIME` cố định giờ này.
- **Chạy ngay** chạy một lần lập tức; nhấn vào nó lại khi bản đó đang chờ hoặc chạy bị từ chối
  ("Đã có một bản sao lưu đang chạy") thay vì xếp hàng hai lần. Một bản sao lưu bị cắt bởi một lần khởi động lại hoặc bởi
  hết bộ nhớ không chặn thao tác này; lần chạy tiếp theo đánh dấu bản bị cắt đó là đã bị gián đoạn.
- **Trên một máy nhỏ** (dưới 4 GB, hoặc giới hạn container dưới 4 GB) restic chạy trên tối đa hai
  nhân với giới hạn bộ nhớ mềm; `GOMAXPROCS` và `GOMEMLIMIT` trong môi trường của Kept (với Compose,
  một `compose.override.yaml`) ghi đè cả hai.
- **Thời gian giữ:** ảnh chụp nhanh mới nhất của mỗi trong số **7 ngày, 4 tuần và 6
  tháng qua** (`KEPT_BACKUP_KEEP_DAILY`, `_WEEKLY`, `_MONTHLY`). `KEPT_BACKUP_KEEP` của bản alpha
  được đọc là số lượng hàng ngày cho một bản phát hành. Các ảnh chụp nhanh được lấy trước khi nâng cấp giữ 3 bản cuối của chúng.
- **Một bản sao lưu nhỏ đáng ngờ** (một bản xuất dưới nửa kích thước của bản tốt cuối cùng, hoặc ít hơn nhiều
  đồ vật, các vị trí hoặc tệp) vẫn được lấy, nhưng không có gì cũ bị loại vào đêm đó và quản trị viên được
  cảnh báo, do đó một đêm xấu không bao giờ có thể đẩy các ảnh chụp nhanh tốt ra ngoài.

## Giám sát

Quản trị → Trạng thái hiển thị bản sao lưu cuối cùng và độ tuổi của nó, số lượng ảnh chụp nhanh, kích thước
của kho lưu trữ, lần diễn tập khôi phục cuối cùng, và các ổ đĩa. Quản trị viên được cảnh báo bằng thư và thông báo đẩy khi:

| Cảnh báo | Khi nào |
|---|---|
| Sao lưu thất bại | một lần chạy thất bại |
| Sao lưu quá cũ | không có bản sao lưu tốt trong 36 giờ khi đã thiết lập đích |
| Kích thước đáng ngờ | một lần chạy nhỏ hơn nhiều so với bản tốt cuối cùng |
| Dung lượng ổ đĩa thấp | ổ đĩa dữ liệu hoặc một đích thư mục đầy 85 % |
| Phiên bản hóa bucket tắt | các tệp ở trong S3 và bucket không giữ bất kỳ phiên bản cũ nào |
| Đến hạn diễn tập khôi phục | không có [diễn tập khôi phục](/vi/admin/restore/#diễn-tập-hàng-tháng) trong 30 ngày |

`/metrics` (với `KEPT_METRICS_TOKEN`) thêm thời gian của bản sao lưu tốt cuối cùng và mức sử dụng
của các ổ đĩa. Xem [giám sát](/vi/admin/observability/).

## Khi các tệp ở trong S3

restic sao lưu các tệp trên ổ đĩa, không phải các đối tượng trong một bucket. Với `KEPT_STORAGE=s3`, ảnh chụp nhanh giữ
cơ sở dữ liệu, bản kê khai và bản sao dễ đọc, và **bucket tự giữ an toàn cho các tệp**:
bật **phiên bản hóa bucket** (và, nếu nhà cung cấp của bạn có điều đó, sao chép sang một vùng khác). Kept
kiểm tra phiên bản hóa trên mọi lần chạy và cảnh báo khi nó tắt. Kiểm tra hàng tuần và diễn tập khôi phục
so sánh mã băm của mọi tệp trong bản kê khai với bucket.

## Các bản sao lưu của bản alpha

Các bản sao lưu được thực hiện trước restic, bởi bản alpha (`runs/` và `blobs/` bên cạnh thư mục `restic/` mới), không bao giờ
được ghi thêm nữa, và vẫn có thể khôi phục với `kept admin restore --legacy <id>` trong một bản phát hành. Xóa
chúng sau khi một ảnh chụp nhanh restic đã vượt qua một lần diễn tập khôi phục.
