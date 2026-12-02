# 离线核对镜像内容，然后观察容器生命周期

## 任务目标

通过两份同名、同尺寸的课程归档理解版本身份。随后区分三种证据：本机读了什么镜像内容，训练机实际启动了什么镜像，容器退出后还留下了什么。

![人类可读标签、清单、配置与压缩层关系图](../figures/oci-layout.png)

两份课程归档采用 OCI Image Layout。索引选择操作系统、处理器架构和清单。清单指向配置和压缩层，每个描述符记录类型、实际字节数和 SHA-256。配置里的 DiffID 则针对同一层解压后的 tar 字节。SHA-256 是内容摘要，可信版本还依赖事先从老师或上游可信渠道取得的完整摘要。标签用于查找，可以被更新。

## 本机实验 · 比较同一标签与平台

在解压目录中运行。Linux/macOS 使用 `python3`。

```powershell
py -3 -B oci_lab.py compare
py -3 -B oci_lab.py inspect fixtures/baseline.oci.tar
py -3 -B oci_lab.py build fixtures/observation-a.txt own-a.oci.tar
```

第一次实验中只把 `ready=1` 变成 `ready=0`。两个结果均标为 `lesson-v1`，均声明 Linux/amd64，文本长度也相同。观察 `changed` 列出的五个字段。解释为何配置也变了：配置记录了层的 `rootfs.diff_ids`，正文的一字节变化一路影响它所引用的摘要。用 `Get-FileHash -LiteralPath own-a.oci.tar -Algorithm SHA256` 或 `sha256sum own-a.oci.tar` 核对重建归档与提供的第一份归档。对于样例 A，清单摘要以 `f2228ea5` 开头，压缩层摘要以 `37b0de5a` 开头，解压层 DiffID 以 `3d7de44b` 开头。

换一份不含个人信息的一行短文本，生成第三份归档并再次对照。输出路径必须尚未存在。用 `--platform linux/arm64` 对课程样例做一次检查时应收到平台不匹配提示，目的是让你先核对机型与镜像目标。此命令只读归档。

```powershell
py -3 -B oci_lab.py inspect fixtures/baseline.oci.tar --platform linux/arm64
py -3 -B -m unittest -v
```

`oci_lab.py` 的 `build` 固化 tar 与 gzip 的时间、文件权属和模式。`read_blob` 核对已读文件的字节数与描述符摘要。`inspect` 解压层并复算 DiffID，读取归档中的文本而无需提取到磁盘。离线输出只证明这份文件符合本课规定的单平台布局与内容字段。出错时依次检查文件名、目标平台、类型、大小和摘要。

## 训练机实验 · 核对实际容器退出

仅在指导员分配且已安装 Docker Engine 的练习环境执行。先用 `docker version` 确认服务端可用。以下示例使用 Docker Official Image hello-world，老师应确认训练机架构与镜像来源。首次取镜像应使用教师批准的网络与镜像源。

```powershell
docker version
docker pull --platform linux/amd64 docker.io/library/hello-world:latest
$LabImage = docker image inspect --format '{{index .RepoDigests 0}}' docker.io/library/hello-world:latest
docker image inspect --format '{{.Id}} {{.Os}}/{{.Architecture}}' $LabImage
docker run --rm --pull never --platform linux/amd64 --network none --read-only --name whu-docker-class-01 $LabImage
$LASTEXITCODE
docker container ls -a --filter 'name=^/whu-docker-class-01$'
docker image inspect --format '{{.Id}} {{.Os}}/{{.Architecture}}' $LabImage
```

在 Bash 用 `lab_image=$(docker image inspect --format '{{index .RepoDigests 0}}' docker.io/library/hello-world:latest)`，镜像参数写 `"$lab_image"`，用 `echo $?` 紧接运行命令检查退出码。把示例容器名换成指导员给你预留的唯一名称。若有多平台镜像，记录实际选择的平台及本地镜像 ID。后续复现先保证同一摘要的平台版本已在本机，再用 `--pull never`。在共享训练机不挂载个人文件和设备、不映射端口。

成功时有实际输出和退出码 0，按该名字查容器只见表头，镜像仍可 inspect。若缺少服务端、实际镜像、权限或指定平台，记录该训练步骤待运行，回到离线原件继续学习。

## 整理观察与验收

比较 `docker run --rm IMAGE COMMAND` 与把 `--rm` 写到镜像或应用命令后的语法。只做参数位置判断，Docker 运行选项应在镜像之前。然后回网页完成镜像、容器、固定版本和最小运行范围的情境题。

## 参考资料

- [OCI Image Layout v1.1.1](https://github.com/opencontainers/image-spec/blob/v1.1.1/image-layout.md)
- [OCI 层的 DiffID](https://github.com/opencontainers/image-spec/blob/v1.1.1/config.md#layer-diffid)
- [Docker 容器运行语法](https://docs.docker.com/reference/cli/docker/container/run/)
- [Docker 按摘要拉取镜像](https://docs.docker.com/reference/cli/docker/image/pull/)
