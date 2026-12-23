# Badminton Activity

羽毛球分局对抗活动网页，基于 Next.js、TypeScript、Tailwind CSS 和本地 JSON 文件存储。

## 本地开发

```bash
npm install
npm run dev
```

打开 http://localhost:3000。

## 当前初始化内容

- Next.js App Router 和 TypeScript
- Tailwind CSS
- 匿名设备令牌工具
- 本地 JSON 存储和原子写入队列
- `data/live` 活动进行中数据目录
- `data/records` 活动结束记录目录
- 产品和技术规格见 [badminton-activity-spec.md](./badminton-activity-spec.md)

## 主要脚本

- `npm run dev` 启动开发服务器
- `npm run lint` 执行 ESLint
- `npm run build` 构建生产版本

## 打球当天运行

提前执行一次 `npm run build`。打球当天执行 `npm start -- -H 0.0.0.0 -p 3000`，局域网用户通过个人 PC 的局域网 IP 访问。活动数据保存在 `data` 目录，活动结束后复制并备份 `data/records`。
