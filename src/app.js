import express from "express";
import { PrismaClient } from "@prisma/client";
import multer from "multer";
import multerS3 from "multer-s3";
import { S3Client, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

const app = express();
const prisma = new PrismaClient();

// AWS S3 설정
const s3 = new S3Client({
  region: "ap-northeast-2",
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  },
});

// multer-s3 설정
const upload = multer({
  storage: multerS3({
    s3: s3,
    bucket: process.env.AWS_BUCKET_NAME,
    key: (req, file, cb) => {
      // ?access=private 인 경우 업로드 위치를 private/ 폴더로 지정
      const isPrivate = req.query.access === "private";
      const folder = isPrivate ? "private/" : "public/";
      cb(null, `${folder}${Date.now()}_${file.originalname}`);
    },
  }),
});

app
  .route("/")
  .get(async (req, res) => {
    const diaryEntries = await prisma.diaryEntry.findMany();
    return res.status(200).json(diaryEntries);
  })
  .post(upload.single("photo"), async (req, res) => {
    const { date, content } = req.body;
    const isPrivate = req.query.access === "private";
    const { location, key } = req.file; // S3에 저장된 경로

    // DB 저장
    const diaryEntry = await prisma.diaryEntry.create({
      data: {
        date: new Date(date),
        content,
        photoUrl: location,
      },
    });

    // private이면 presigned URL 생성
    let presignedUrl = null;
    if (isPrivate) {
      const command = new GetObjectCommand({
        Bucket: process.env.AWS_BUCKET_NAME,
        Key: key,
      });
      presignedUrl = await getSignedUrl(s3, command, { expiresIn: 60 * 5 }); // 5분
    }

    return res.json({
      ...diaryEntry,
      presignedUrl,
    });
  });

app.listen(3000, () => {
  console.log("Server is listening on port 3000");
});
