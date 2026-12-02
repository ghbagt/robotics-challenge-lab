# 竞赛社区

[竞赛社区](http://127.0.0.1:3183/#/community) · [竞赛成果](http://127.0.0.1:3183/#/awards) · [返回平台 README](../../README.md)

学生可发布可复现的问题，说明输入、环境、已尝试的方法和预期结果。悬赏会占用提问者余额，采纳有偿回答后进入答者的流通余额。学生可查阅赛道组队、教练或志愿咨询信息、公告及公开成果。

教师和管理员按各自权限处理答疑、排班、反馈和公开内容。涉及真实网络、个人资料或赛场原件的内容，按平台资料公开范围核对后发布。组队后的任务和凭证审核另见 [竞赛与备赛](../competition/README.md)，悬赏流通见 [学习币](../learning-coins/README.md)。

[community.js](../../public/community.js) 和 [community.mjs](../../server/community.mjs) 提供工作台和 `/api/community`。运行 `node --test tests/community-forum.test.mjs tests/community-schedules.test.mjs tests/community-journey.test.mjs` 验证社区主流程。
