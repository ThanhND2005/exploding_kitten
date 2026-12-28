const cat =
  'Ghép hai lá cùng loại để cướp ngẫu nhiên, ba lá để gọi tên lá cần lấy, hoặc năm lá khác tên để lấy lại bài đã bỏ.'
export const cards = {
  bomb: [
    'Exploding Kitten',
    'Dùng Defuse rồi bí mật đặt lại bom. Thiếu Defuse, bạn sẽ nổ trừ khi còn chỗ giữ bom nhờ Streaking Kitten.',
  ],
  defuse: [
    'Defuse',
    'Giữ lại để gỡ bom khi gặp nguy hiểm. Sau khi gỡ, bạn chọn vị trí giấu bom trong chồng rút.',
  ],
  attack: [
    'Attack ×2',
    'Kết thúc lượt mà không rút. Người kế tiếp nhận 2 lượt, cộng cả số lượt bạn còn nợ nếu đang bị tấn công.',
  ],
  skip: [
    'Skip',
    'Bỏ qua một lượt mà không rút bài. Nếu đang nợ nhiều lượt, bạn vẫn phải đi các lượt còn lại.',
  ],
  favor: ['Favor', 'Chọn đối thủ. Họ tự chọn một lá trên tay để đưa cho bạn.'],
  shuffle: [
    'Shuffle',
    'Xáo trộn bí mật toàn bộ chồng rút. Lượt của bạn tiếp tục.',
  ],
  see: [
    'See the Future ×3',
    'Xem riêng 3 lá trên cùng rồi đặt lại đúng thứ tự.',
  ],
  nope: [
    'Nope',
    'Chặn một hành động vừa đánh, kể cả ngoài lượt. Chặn thêm một lần để khôi phục tác dụng.',
  ],
  taco: ['Tacocat', cat],
  potato: ['Hairy Potato Cat', cat],
  melon: ['Cattermelon', cat],
  beard: ['Beard Cat', cat],
  rainbow: ['Rainbow-Ralphing Cat', cat],
  implode: [
    'Imploding Kitten',
    'Lần đầu, đặt ngửa lá này vào chồng rút. Ai rút khi lá đã ngửa sẽ nổ ngay, kể cả khi có Defuse.',
  ],
  target: [
    'Targeted Attack ×2',
    'Chọn bất kỳ đối thủ nào nhận 2 lượt và cả số lượt bạn đang nợ. Bạn không cần rút.',
  ],
  feral: ['Feral Cat', 'Thay cho một lá mèo thường trong bộ đôi hoặc bộ ba.'],
  alter: [
    'Alter the Future ×3',
    'Xem riêng và sắp xếp lại 3 lá đầu chồng rút.',
  ],
  reverse: [
    'Reverse',
    'Đảo chiều chơi và bỏ qua một lượt. Chuyển số lượt còn nợ sang người kế tiếp theo chiều mới.',
  ],
  bottom: [
    'Draw From the Bottom',
    'Kết thúc một lượt bằng cách rút lá dưới đáy thay vì lá trên cùng.',
  ],
  streak: [
    'Streaking Kitten',
    'Giữ trên tay để giấu được một bom. Mất lá này khi đang giữ bom, bạn phải gỡ ngay.',
  ],
  catomic: [
    'Catomic Bomb',
    'Đưa mọi Exploding Kitten trong chồng rút lên đầu sau khi xào. Kết thúc một lượt mà không rút.',
  ],
  see5: ['See the Future ×5', 'Xem riêng 5 lá trên cùng, giữ nguyên thứ tự.'],
  alter5: [
    'Alter the Future ×5',
    'Xem riêng và sắp xếp lại 5 lá đầu chồng rút.',
  ],
  super: [
    'Super Skip',
    'Bỏ qua toàn bộ lượt còn lại của bạn mà không rút bài.',
  ],
  garbage: [
    'Garbage Collection',
    'Mỗi người bí mật góp một lá vào chồng rút rồi xào lại.',
  ],
  curse: [
    'Curse of the Cat Butt',
    'Làm một đối thủ mù bài. Họ phải đánh ngẫu nhiên cho tới khi rút thành công.',
  ],
  mark: [
    'Mark',
    'Lật ngửa ngẫu nhiên một lá trên tay đối thủ cho cả bàn thấy đến khi lá đó rời tay.',
  ],
  swap: [
    'Swap Top and Bottom',
    'Đổi chỗ hai lá trên cùng và dưới cùng, không nhìn mặt bài.',
  ],
  bark: [
    'Barking Kitten',
    'Ai giữ lá còn lại phải gỡ hoặc nổ. Nếu chưa ai giữ, bạn đặt lá này trước mặt và có thể bị tấn công sau.',
  ],
  tower: [
    'Tower of Power',
    'Dùng 6 lá dự trữ để thay thế khi đối thủ lấy bài của bạn.',
  ],
  now: [
    'Alter the Future NOW',
    'Sắp xếp lại 3 lá trên cùng. Có thể đánh ngoài lượt khi chưa có hành động đang xử lý.',
  ],
  share: [
    'Share the Future ×3',
    'Sắp xếp lại 3 lá đầu, sau đó cho người kế tiếp xem thứ tự mới.',
  ],
  bury: [
    'Bury',
    'Xem lá trên cùng và chôn lại để kết thúc một lượt. Cẩn thận với Imploding Kitten đang ngửa.',
  ],
  potluck: [
    'Potluck',
    'Bắt đầu từ bạn, mỗi người lần lượt đặt úp một lá lên đầu chồng rút theo chiều chơi.',
  ],
  personal: [
    'Personal Attack ×3',
    'Tự nhận 3 lượt liên tiếp, cộng cả lượt đang nợ. Có thể đánh Attack để chuyển lượt.',
  ],
  take: [
    'I’ll Take That',
    'Lấy lá đối thủ rút lần tới sau khi họ xem. Nếu nhận bom, bạn phải xử lý.',
  ],
  pair: ['Bộ đôi', 'Chọn một đối thủ để cướp ngẫu nhiên một lá.'],
  trio: [
    'Bộ ba',
    'Chọn đối thủ rồi gọi tên một lá. Bạn lấy được lá đó nếu họ có.',
  ],
  five: ['Năm lá khác tên', 'Chọn một lá từ chồng bài bỏ để lấy lại.'],
}
export const title = (k) => cards[k]?.[0] || k
const sheets = ['basic', 'imploding', 'streaking', 'barking']
export const cardURL = ({ set, art }) => `/art/cards/${sheets[set]}-${art}.webp`
export function frame({ set, art }) {
  const [cols, x, y, dx, dy, w, h, scale] = [
    [8, 17, 25, 105, 159.3, 95, 149, 2],
    [4, 55, 31, 192, 221, 178, 207, 2],
    [5, 69, 26, 148, 204, 134, 191, 8 / 3],
    [4, 26, 36, 207.3, 221, 190, 201, 2],
  ][set]
  return [x + (art % cols) * dx, y + Math.floor(art / cols) * dy, w, h].map(
    (x) => Math.round(x * scale),
  )
}
export function face(c, w = 84, originalRatio = false) {
  if (!c) return '<i class="back"></i>'
  const [, , width, height] = frame(c)
  const ratio = originalRatio ? height / width : 1.46
  return `<img class="face" src="${cardURL(c)}" alt="${title(c.k)}" draggable="false" style="width:${w}px;height:${w * ratio}px">`
}
