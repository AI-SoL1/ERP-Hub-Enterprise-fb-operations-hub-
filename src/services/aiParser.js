const Groq = require("groq-sdk");
require("dotenv").config();

// =========================================================================
// [KHỐI AI - 1: CẤU HÌNH DANH SÁCH KEYS VÀ XOAY VÒNG (ROTATION SETTINGS)]
// =========================================================================
const groqApiKeys = process.env.GROQ_API_KEYS 
  ? process.env.GROQ_API_KEYS.split(",").map(k => k.trim()).filter(Boolean)
  : [];

let currentKeyIndex = 0;

function getGroqClient() {
  if (groqApiKeys.length === 0) {
    const backupKey = process.env.GROQ_API_KEY;
    if (backupKey) return new Groq({ apiKey: backupKey });
    return null;
  }
  const activeKey = groqApiKeys[currentKeyIndex];
  return new Groq({ apiKey: activeKey });
}

function rotateApiKey() {
  if (groqApiKeys.length <= 1) return false;
  currentKeyIndex = (currentKeyIndex + 1) % groqApiKeys.length;
  return true;
}

// =========================================================================
// [KHỐI AI - 2: XỬ LÝ CHÍNH & RETRY THEO HẠN NGẠCH (MAIN PARSER VỚI AI)]
// =========================================================================
async function parseMessage(rawMessage, type) {
  const maxAttempts = Math.max(groqApiKeys.length, 1);

const prompt = `
Bạn là một trợ lý AI chuyên nghiệp có nhiệm vụ bóc tách danh sách nguyên vật liệu / đơn hàng F&B.
Hãy đọc tin nhắn báo cáo từ nhân viên và trích xuất thành một chuỗi JSON mảng duy nhất.

Nhiệm vụ xử lý dữ liệu:
- Nhận diện danh sách các mặt hàng trong tin nhắn. Mỗi mặt hàng phải có:
   - "name": Tên mặt hàng được trích xuất.
     ⚠️ QUY TẮC TỐI CAO VỀ TÊN MẶT HÀNG (TUYỆT ĐỐI KHÔNG TỰ SÁNG TÁC / KHÔNG LẪN LỘN DÒNG):
     1. Bạn CHỈ ĐƯỢC QUY ĐỔI nếu từ ngữ khớp chính xác với danh sách viết tắt cố định sau đây:
        + "ro80+", "ro 80+", "robusta" -> Chuyển thành đúng: "Cà phê Robusta 80+"
        + "m50", "moka 50" -> Chuyển thành đúng: "Cà phê Moka 50+"
        + "mix" -> Chuyển thành đúng: "Cà phê Mix"
        + "arabica" -> Chuyển thành đúng: "Cà phê Arabica"
        + "sua dac", "sd" -> Chuyển thành đúng: "Sữa đặc"
        + "cacao" -> Chuyển thành đúng: "Bột Cacao"
     2. ĐỐI VỚI CÁC MẶT HÀNG KHÁC NGOÀI DANH SÁCH TRÊN: Giữ NGUYÊN BẢN cụm từ nhân viên viết. Tuyệt đối KHÔNG tự ý suy đoán tên đầy đủ, KHÔNG tự thêm thắt từ ngữ (ví dụ không tự thêm chữ "Cà phê" nếu nhân viên không gõ), và KHÔNG ĐƯỢC lấy từ ngữ ở dòng này trộn lẫn sang dòng khác (Ví dụ: dòng trên ghi "ro 80+", dòng dưới ghi "costa black honey" thì dòng trên phải xử lý độc lập ra "Cà phê Robusta 80+", TUYỆT ĐỐI KHÔNG ĐƯỢC biến đổi thành "Cà phê Costatica").
     3. Chỉ chuẩn hóa bằng cách viết hoa chữ cái đầu tiên của chuỗi tên nguyên bản nếu nó viết thường (ví dụ: "kenya murrang" -> "Kenya murrang", "costa black honey" -> "Costa black honey").

   - "quantity": Số lượng (Phải ép về kiểu số thực hoặc số nguyên, không để dạng chữ).
     ⚠️ ĐIỀU KIỆN BẮT BUỘC VỀ SỐ LƯỢNG: Số lượng trích xuất phải LUÔN LUÔN LÀ SỐ DƯƠNG LỚN HƠN 0. Nhân viên thường gõ dấu gạch đầu dòng (-) ở đầu dòng theo thói quen liệt kê (ví dụ: "- 5 hộp sữa", "-5 lon", hoặc "- Sữa đặc: 2"), đây hoàn toàn là ký tự bullet point danh sách, TUYỆT ĐỐI KHÔNG ĐƯỢC hiểu là số âm.

   - "unit": Đơn vị tính (Ví dụ: "Hộp", "Kg", "Lít", "Chai", "Túi", "Lon").

YÊU CẦU ĐẶC BIỆT:
- Trả về kết quả DUY NHẤT dưới dạng chuỗi JSON hợp lệ theo cấu trúc bên dưới, không chứa markdown (không bao gồm kí tự \`\`\`json), không giải thích gì thêm ngoài JSON.

Cấu trúc JSON đầu ra bắt buộc:
{
  "date": "${new Date().toISOString().split('T')[0]}",
  "items": [
    {
      "name": "Tên mặt hàng sau khi áp dụng nghiêm ngặt quy tắc tối cao trên",
      "quantity": 10,
      "unit": "Đơn vị tính"
    }
  ]
}

Nội dung tin nhắn cần phân tích:
"${rawMessage}"
`;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const groqClient = getGroqClient();
    if (!groqClient) return mockParse(rawMessage, type);

    try {
      const chatCompletion = await groqClient.chat.completions.create({
        messages: [{ role: "user", content: prompt }],
        model: "llama-3.3-70b-versatile",
        temperature: 0.1,
        max_tokens: 1024
      });

      const responseText = chatCompletion.choices[0].message.content.trim();
      const cleanJsonString = responseText.replace(/^```json\s*/i, "").replace(/```$/, "").trim();
      const parsedJson = JSON.parse(cleanJsonString);
      
      return {
        brand: "C'art Coffee Group",
        store: "Đang tính", 
        date: parsedJson.date || new Date().toISOString().split('T')[0],
        reportType: type,
        isMock: false,
        items: parsedJson.items || []
      };

    } catch (error) {
      const errorMessage = error.message || "";
      const statusCode = error.status || 0;
      const isRateLimit = statusCode === 429 || errorMessage.toLowerCase().includes("rate limit") || errorMessage.toLowerCase().includes("quota");

      if (isRateLimit && attempt < maxAttempts) {
        rotateApiKey();
        continue; 
      }
      if (attempt === maxAttempts) {
        return mockParse(rawMessage, type);
      }
      break; 
    }
  }
  return mockParse(rawMessage, type);
}

async function mockParse(rawMessage, type) {
  console.log("🚨 [SỰ CỐ HẠN NGẠCH] Đang kích hoạt cứu cánh Regex cấp tốc...");
  
  try {
    const adminId = process.env.ROLE_VP_ADMIN_IT;
    if (adminId && typeof global.client !== 'undefined' && global.client.users) {
      const admin = await global.client.users.fetch(adminId).catch(() => null);
      if (admin) {
        await admin.send(`🚨 **CẢNH BÁO: HỆ THỐNG CẠN KIỆT API KEYS (GROQ AI DOWN)**\n• Khởi động bộ lọc Regex xử lý thô.`);
      }
    }
  } catch (dmError) {
    console.error("⚠️ Không thể bắn DM cảnh báo cho Admin:", dmError.message);
  }

  const items = [];
  const lines = rawMessage.split('\n');
  
  lines.forEach(line => {
    // 🛠️ ĐÃ SỬA: Gọt sạch toàn bộ các ký tự gạch đầu dòng (-), dấu cộng (+), dấu chấm tròn liệt kê ở đầu câu trước khi phân tích
    const cleanLine = line.trim().replace(/^[-+\s•*]+/g, "").trim();
    if (!cleanLine) return;

    // Khớp mẫu: [Số lượng] [Đơn vị] [Tên mặt hàng]
    const match = cleanLine.match(/(?:\\+|-)?\\s*(\\d+(?:\\.\\d+)?)\\s*(kg|lít|l|hộp|lon|chai|túi|thùng|cái)?\\s*([a-zA-ZÀ-ỹ\\s]+)/i);
    if (match) {
      items.push({
        name: match[3].trim(),
        quantity: parseFloat(match[1]),
        unit: match[2] ? match[2].trim() : "Đơn vị"
      });
    } else {
      // Khớp mẫu ngược: [Tên mặt hàng] : [Số lượng] [Đơn vị]
      const reverseMatch = cleanLine.match(/([a-zA-ZÀ-ỹ\\s]+)[:\\s]+(\\d+(?:\\.\\d+)?)\\s*([a-zA-ZÀ-ỹ]+)?/);
      if (reverseMatch) {
        items.push({
          name: reverseMatch[1].trim(),
          quantity: parseFloat(reverseMatch[2]),
          unit: reverseMatch[3] ? reverseMatch[3].trim() : "Đơn vị"
        });
      }
    }
  });

  return {
    brand: "⚠️ [AI GIẢ LẬP]",
    store: "Chờ rà soát",
    date: new Date().toISOString().split('T')[0],
    reportType: type, 
    isMock: true,
    items: items.length > 0 ? items : [{ name: "Nguyên vật liệu không rõ tên", quantity: 1, unit: "Chờ rà soát" }]
  };
}

module.exports = { parseMessage };