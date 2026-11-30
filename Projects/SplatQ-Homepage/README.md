# SplatQ 项目主页

解压全部文件，进入含有 `index.html` 的 `SplatQ-Homepage` 目录，在该目录打开终端。使用 Python 3 启动本地静态服务器。

**Windows**

```powershell
py -m http.server 8000 --bind 127.0.0.1
```

**macOS / Linux**

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

打开 <http://127.0.0.1:8000/> 查看主页。用此方式打开时，「比例与轮数」可以加载随包提供的实验数据。按 Ctrl+C 关闭服务。

页面入口为 `index.html`。图像、论文 PDF 和实验数据均在 `assets/` 中。部署到静态网站时，将含有 `index.html` 的目录作为网站根目录。
