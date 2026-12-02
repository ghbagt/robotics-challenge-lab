<#
.SYNOPSIS
  Render the editable lesson guide data as 1280 × 512 PNG figures.
.EXAMPLE
  pwsh -File scripts/build-lesson-visuals.ps1
#>
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$root = Split-Path $PSScriptRoot -Parent
$lessonFile = Join-Path $root 'content/lesson-visuals.json'
$output = Join-Path $root 'public/assets/lessons'
$lessons = Get-Content -Raw -LiteralPath $lessonFile | ConvertFrom-Json -AsHashtable
New-Item -ItemType Directory -Path $output -Force | Out-Null

function Get-Color([string] $hex) { [Drawing.ColorTranslator]::FromHtml($hex) }

function Write-Label($paint, [string] $value, [float] $x, [float] $y, [float] $width, [float] $height,
    [int] $size, [string] $color, [bool] $bold = $false, [bool] $center = $false) {
    $style = if ($bold) { [Drawing.FontStyle]::Bold } else { [Drawing.FontStyle]::Regular }
    $font = [Drawing.Font]::new('Microsoft YaHei', $size, $style, [Drawing.GraphicsUnit]::Pixel)
    $brush = [Drawing.SolidBrush]::new((Get-Color $color))
    $format = [Drawing.StringFormat]::new()
    if ($center) { $format.Alignment = [Drawing.StringAlignment]::Center }
    try { $paint.DrawString($value, $font, $brush, [Drawing.RectangleF]::new($x, $y, $width, $height), $format) }
    finally { $format.Dispose(); $brush.Dispose(); $font.Dispose() }
}

function Write-Box($paint, [float] $x, [float] $y, [float] $width, [float] $height, [string] $fill,
    [string] $edge = '', [int] $radius = 14) {
    $path = [Drawing.Drawing2D.GraphicsPath]::new()
    $diameter = 2 * $radius
    $path.AddArc($x, $y, $diameter, $diameter, 180, 90)
    $path.AddArc($x + $width - $diameter, $y, $diameter, $diameter, 270, 90)
    $path.AddArc($x + $width - $diameter, $y + $height - $diameter, $diameter, $diameter, 0, 90)
    $path.AddArc($x, $y + $height - $diameter, $diameter, $diameter, 90, 90)
    $path.CloseFigure()
    $brush = [Drawing.SolidBrush]::new((Get-Color $fill))
    try {
        $paint.FillPath($brush, $path)
        if ($edge) {
            $pen = [Drawing.Pen]::new((Get-Color $edge), 1.5)
            try { $paint.DrawPath($pen, $path) }
            finally { $pen.Dispose() }
        }
    }
    finally { $brush.Dispose(); $path.Dispose() }
}

function Write-Line($paint, [float] $x1, [float] $y1, [float] $x2, [float] $y2, [string] $color,
    [float] $width = 3, [bool] $pointer = $false, [bool] $dash = $false) {
    $pen = [Drawing.Pen]::new((Get-Color $color), $width)
    $arrow = $null
    try {
        $pen.StartCap = [Drawing.Drawing2D.LineCap]::Round
        $pen.EndCap = [Drawing.Drawing2D.LineCap]::Round
        if ($dash) { $pen.DashStyle = [Drawing.Drawing2D.DashStyle]::Dash }
        if ($pointer) {
            $arrow = [Drawing.Drawing2D.AdjustableArrowCap]::new(4, 5)
            $pen.CustomEndCap = $arrow
        }
        $paint.DrawLine($pen, $x1, $y1, $x2, $y2)
    } finally {
        if ($arrow) { $arrow.Dispose() }
        $pen.Dispose()
    }
}

function Write-Dot($paint, [float] $x, [float] $y, [float] $radius, [string] $color, [string] $edge = '') {
    $brush = [Drawing.SolidBrush]::new((Get-Color $color))
    try {
        $paint.FillEllipse($brush, $x - $radius, $y - $radius, 2 * $radius, 2 * $radius)
        if ($edge) {
            $pen = [Drawing.Pen]::new((Get-Color $edge), 2)
            try { $paint.DrawEllipse($pen, $x - $radius, $y - $radius, 2 * $radius, 2 * $radius) }
            finally { $pen.Dispose() }
        }
    } finally { $brush.Dispose() }
}

function Write-Path($paint, [array] $points, [string] $color, [float] $width = 4, [bool] $dash = $false) {
    $pen = [Drawing.Pen]::new((Get-Color $color), $width)
    try {
        $pen.StartCap = [Drawing.Drawing2D.LineCap]::Round
        $pen.EndCap = [Drawing.Drawing2D.LineCap]::Round
        $pen.LineJoin = [Drawing.Drawing2D.LineJoin]::Round
        if ($dash) { $pen.DashStyle = [Drawing.Drawing2D.DashStyle]::Dash }
        [Drawing.PointF[]] $shape = foreach ($pair in $points) {
            [Drawing.PointF]::new([float]$pair[0], [float]$pair[1])
        }
        $paint.DrawLines($pen, $shape)
    } finally { $pen.Dispose() }
}

function Write-PanelLabel($paint, [string] $text, [int] $center, [int] $top = 282) {
    Write-Label $paint $text ($center - 120) $top 240 31 20 '#425c71' $true $true
}

function Write-Widget($paint, [int] $left, [int] $top, [int] $width, [int] $height, [string] $accent, [string] $content) {
    Write-Box $paint $left $top $width $height '#ffffff' '#c7d9e8' 10
    for ($dot = 0; $dot -lt 3; $dot++) { Write-Dot $paint ($left + 14 + $dot * 13) ($top + 14) 3 '#95adbf' }
    Write-Line $paint ($left + 3) ($top + 27) ($left + $width - 3) ($top + 27) '#dfe8f1' 1
    Write-Label $paint $content ($left + 12) ($top + 42) ($width - 24) 40 19 $accent $true $true
}

function Write-Illustration($paint, [string] $kind, [string] $accent, [string] $tint) {
    switch ($kind) {
        'battery' {
            Write-Box $paint 195 160 182 86 '#ffffff' $accent 15
            Write-Box $paint 378 184 19 36 $accent '' 7
            foreach ($offset in 0,38,76) { Write-Box $paint (216+$offset) 179 29 48 $accent '' 7 }
            Write-Line $paint 431 202 523 202 $accent 3 $true
            Write-Path $paint @(@(554,169),@(616,143),@(678,169),@(670,226),@(616,259),@(562,226),@(554,169)) $accent 4
            Write-Path $paint @(@(587,205),@(606,222),@(643,185)) $accent 5
            Write-Line $paint 714 202 807 202 $accent 3 $true
            Write-Box $paint 837 158 201 88 '#ffffff' '#d1dfea' 14
            Write-Dot $paint 878 202 14 '#127168'
            Write-Line $paint 905 190 1005 190 '#97adb9' 3
            Write-Line $paint 905 214 983 214 '#97adb9' 3
            Write-PanelLabel $paint '外观与接头' 293
            Write-PanelLabel $paint '用前安全判断' 615
            Write-PanelLabel $paint '确认允许上电' 936
        }
        { $_ -in @('terminal','network','container','storage','media-check') } {
            $labels = switch ($kind) {
                'terminal' { @('个人工作目录','打开练习文件','读取程序输出') }
                'network' { @('本机终端','课程授权接入','指定主机或页面') }
                'container' { @('镜像与标签','运行中的容器','输出与退出状态') }
                'storage' { @('机型匹配的镜像','目标存储介质','启动核查') }
                'media-check' { @('从实际字节计算','按主控分支匹配','保留实测版本') }
            }
            $values = switch ($kind) {
                'terminal' { @('>  pwd','hello.py','执行结果') }
                'network' { @('客户端','身份核对','授权目标') }
                'container' { @('image:tag','container','stdout') }
                'storage' { @('镜像文件','SD CARD','启动版本') }
                'media-check' { @('SHA-256','microSD / NVMe','首次冷启动') }
            }
            for ($i = 0; $i -lt 3; $i++) {
                $x = 136 + 366 * $i
                Write-Widget $paint $x 156 218 87 $accent $values[$i]
                Write-PanelLabel $paint $labels[$i] ($x + 109)
                if ($i -lt 2) { Write-Line $paint ($x + 240) 200 ($x + 344) 200 $accent 4 $true }
            }
        }
        'travel' {
            Write-Line $paint 233 220 1032 220 '#8ba6bb' 3 $true
            foreach ($n in 1..9) { Write-Line $paint (241+$n*75) 213 (241+$n*75) 229 '#a6b8c8' 2 }
            Write-Dot $paint 635 220 8 '#244962'
            Write-Line $paint 626 184 365 184 '#62488f' 4 $true
            Write-Line $paint 646 184 920 184 $accent 4 $true
            Write-Label $paint '反向位移' 383 144 206 35 22 '#62488f' $true $true
            Write-Label $paint '正向位移' 696 144 206 35 22 $accent $true $true
            Write-PanelLabel $paint '统一参考方向与单位' 635 257
        }
        'relative-path' {
            Write-Box $paint 143 126 405 163 '#ffffff' '#c6dbe8' 15
            Write-Box $paint 735 126 402 163 '#ffffff' '#c6dbe8' 15
            Write-Label $paint '父目录 · 当前工作目录' 169 139 351 34 24 $accent $true
            Write-Label $paint '子目录 · lab-practice' 761 139 350 34 24 $accent $true
            Write-Label $paint 'cat ./result.txt' 169 188 351 28 22 '#425c71' $true
            Write-Label $paint 'cat ./result.txt' 761 188 350 28 22 '#425c71' $true
            Write-Label $paint 'parent archive' 169 229 351 32 23 '#925b34' $true
            Write-Label $paint 'robot ready' 761 229 350 32 23 '#146c66' $true
            Write-Line $paint 562 206 720 206 $accent 3 $true
            Write-Label $paint 'cd lab-practice' 554 159 166 28 17 $accent $true $true
            Write-Label $paint '从父目录也可读 lab-practice/result.txt' 712 293 451 31 18 '#425c71' $false $true
        }
        'twist-evidence' {
            $panels = @(
                @{x=108; title='仅转向帧'; value='0 m/s　+0.18 rad/s'; hint='收到非零运动指令'; color='#61448c'},
                @{x=461; title='收到全零帧'; value='六项速度都为 0'; hint='收到全零，模拟器清零'; color='#146c66'},
                @{x=814; title='缺全零帧或无发端'; value='没有有效全零'; hint='仅本机模拟器清零'; color='#8b5627'}
            )
            foreach ($panel in $panels) {
                Write-Box $paint $panel.x 133 337 159 '#ffffff' '#d5c8e6' 14
                Write-Label $paint $panel.title ($panel.x+18) 146 301 32 20 $panel.color $true
                Write-Label $paint $panel.value ($panel.x+18) 191 301 37 24 '#253950' $true
                Write-Label $paint $panel.hint ($panel.x+18) 241 301 28 19 $panel.color
            }
        }
        'travel-check' {
            $values = @('travel.py','5 / 5','同一份 .py')
            $labels = @('编写并保存函数','公开输入逐项检查','上传给网站独立评测')
            for ($step = 0; $step -lt $values.Count; $step++) {
                $x = 164 + 365 * $step
                Write-Widget $paint $x 151 220 92 $accent $values[$step]
                Write-PanelLabel $paint $labels[$step] ($x + 110) 276
                if ($step -lt 2) { Write-Line $paint ($x + 246) 199 ($x + 337) 199 $accent 3 $true }
            }
        }
        'penalty-outcome' {
            $centers = 272,641,1011
            $labels = @('球体仍在线前','球心已过参考线','球体完整过线')
            $ballOffsets = -52,5,48
            for ($i = 0; $i -lt $centers.Count; $i++) {
                $x = $centers[$i]
                Write-Box $paint ($x - 101) 138 202 105 '#3c6855' '' 15
                Write-Line $paint $x 152 $x 231 '#e9f5ec' 4
                Write-Dot $paint ($x + $ballOffsets[$i]) 190 19 '#b88be1' '#eedafa'
                Write-PanelLabel $paint $labels[$i] $x 266
            }
        }
        'sprint-timing' {
            Write-Line $paint 123 207 1143 207 '#a8bac9' 3 $true
            Write-Line $paint 222 207 998 207 $accent 6
            $locations = 222,383,704,784,998
            $times = @('0.08 s','0.20 s','0.44 s','0.50 s','0.66 s')
            for ($i=0; $i -lt $locations.Count; $i++) {
                $x = $locations[$i]
                Write-Dot $paint $x 207 8 $accent
                Write-Label $paint $times[$i] ($x-51) 230 102 26 17 '#425c71' $true $true
            }
            Write-Label $paint '起线 · 第 1 帧' 125 151 194 35 21 $accent $true $true
            Write-Label $paint '终线 · 第 5 帧' 900 151 196 35 21 $accent $true $true
            Write-Label $paint '按开始显示时间相减 · 0.58 s' 400 151 400 35 20 '#425c71' $true $true
        }
        'stop-evidence' {
            Write-Line $paint 157 204 1119 204 '#a8bac9' 3 $true
            Write-Line $paint 616 204 996 204 '#216c58' 7
            Write-Dot $paint 236 204 8 $accent
            Write-Dot $paint 331 204 8 $accent
            Write-Dot $paint 616 204 8 '#216c58'
            Write-Dot $paint 996 204 8 '#216c58'
            Write-Label $paint '请求停止 · 400 ms' 135 148 202 34 20 $accent $true $true
            Write-Label $paint '控制回执 · 450 ms' 230 226 202 34 20 $accent $true $true
            Write-Label $paint '外部观察开始 · 600 ms' 495 226 240 34 19 '#216c58' $true $true
            Write-Label $paint '画面确认停稳 · 800 ms' 876 226 240 34 19 '#216c58' $true $true
            Write-Label $paint '位置连续可见' 677 149 247 34 20 '#216c58' $true $true
        }
        'oci-layout' {
            Write-Widget $paint 108 153 216 86 $accent '索引 · 标签与平台'
            Write-Widget $paint 446 153 228 86 $accent 'manifest · 清单'
            Write-Line $paint 339 199 430 199 $accent 3 $true
            Write-Line $paint 690 198 756 198 $accent 3
            Write-Line $paint 756 154 756 252 $accent 3
            Write-Line $paint 756 154 845 154 $accent 3 $true
            Write-Line $paint 756 252 845 252 $accent 3 $true
            Write-Widget $paint 861 109 261 86 $accent '配置 · 解压层 DiffID'
            Write-Widget $paint 861 209 261 86 $accent '压缩层 · SHA-256'
            Write-PanelLabel $paint '逐个核对摘要与字节数' 557 274
        }
        'git-snapshots' {
            Write-Widget $paint 100 155 240 87 $accent 'HEAD · 20 Hz'
            Write-Widget $paint 518 155 240 87 $accent '暂存区 · 10 Hz'
            Write-Widget $paint 936 155 240 87 $accent '工作区 · 5 Hz'
            Write-Line $paint 356 202 501 202 $accent 3 $true
            Write-Line $paint 772 202 918 202 $accent 3 $true
            Write-Label $paint 'git diff --cached' 347 155 166 35 17 '#425c71' $true $true
            Write-Label $paint 'git diff' 765 155 162 35 17 '#425c71' $true $true
            Write-PanelLabel $paint '保留三份内容' 638 276
        }
        { $_ -in @('git','reproduction') } {
            $labels = if ($kind -eq 'reproduction') { @('固定版本','0.8 秒','1.0 秒','独立复跑') } else { @('编辑','暂存','提交','复查') }
            $annotation = if ($kind -eq 'reproduction') { '只改变时长' } else { '版本与变化可核对' }
            $centers = 300,540,780,985
            Write-Line $paint 220 214 1047 214 '#9cb5c8' 3 $true
            for ($i=0; $i -lt $centers.Count; $i++) {
                Write-Dot $paint $centers[$i] 214 19 '#ffffff' $accent
                Write-Dot $paint $centers[$i] 214 7 $accent
                Write-PanelLabel $paint $labels[$i] $centers[$i] 260
            }
            Write-Path $paint @(@(540,191),@(616,143),@(706,143),@(780,191)) '#9184ae' 3 $true
            Write-Label $paint $annotation 538 112 250 30 18 '#425c71' $false $true
        }
        'ros' {
            Write-Widget $paint 194 154 184 85 $accent '发布'
            Write-Line $paint 392 198 510 198 $accent 4 $true
            Write-Box $paint 544 158 197 81 '#ffffff' '#b9d3e3' 20
            Write-Label $paint 'Twist' 547 183 191 45 28 $accent $true $true
            Write-Line $paint 757 198 861 198 $accent 4 $true
            Write-Widget $paint 894 154 184 85 $accent '订阅'
            Write-PanelLabel $paint '速度字段与单位' 644
            Write-PanelLabel $paint '测试节点' 286
            Write-PanelLabel $paint '本地监听' 986
        }
        { $_ -in @('vision','yolo') } {
            $labels = if ($kind -eq 'vision') { @('原图','颜色掩膜','目标位置') } else { @('输入图像','候选框','筛选结果') }
            for ($i = 0; $i -lt 3; $i++) {
                $left = 167 + $i * 333
                $bg = if ($i -eq 1 -and $kind -eq 'vision') { '#1d3441' } else { '#e0f0ec' }
                Write-Box $paint $left 133 256 123 $bg '#a9c5cf' 14
                if ($kind -eq 'vision' -and $i -eq 1) {
                    Write-Dot $paint ($left + 141) 193 27 '#ffffff'
                } else {
                    Write-Line $paint ($left + 16) 229 ($left + 111) 157 '#ffffff' 4
                    Write-Dot $paint ($left + 141) 193 27 '#c34449'
                }
                if ($kind -eq 'vision' -and $i -eq 2) {
                    Write-Line $paint ($left + 96) 193 ($left + 185) 193 '#244962' 2
                    Write-Line $paint ($left + 141) 149 ($left + 141) 238 '#244962' 2
                    Write-Dot $paint ($left + 141) 193 5 '#ffffff' $accent
                }
                if ($kind -eq 'yolo' -and $i -gt 0) {
                    Write-Path $paint @(@(($left+106),158),@(($left+176),158),@(($left+176),226),@(($left+106),226),@(($left+106),158)) $accent 3
                    if ($i -eq 1) { Write-Path $paint @(@(($left+128),133),@(($left+215),133),@(($left+215),207),@(($left+128),207),@(($left+128),133)) '#926239' 2 $true }
                }
                Write-PanelLabel $paint $labels[$i] ($left + 128)
                if ($i -lt 2) { Write-Line $paint ($left + 276) 194 ($left + 316) 194 $accent 3 $true }
            }
        }
        'line' {
            Write-Box $paint 220 133 820 124 '#ffffff' '#c6dbe8' 12
            foreach ($point in @(@(250,235),@(308,210),@(368,212),@(435,186),@(501,185),@(565,172),@(632,173),@(696,158),@(763,149),@(814,143))) {
                Write-Dot $paint $point[0] $point[1] 5 '#76949f'
            }
            Write-Line $paint 245 236 858 140 $accent 5 $true
            Write-Line $paint 948 236 945 144 '#62488f' 5 $true
            Write-PanelLabel $paint '从像素点拟合方向' 632
        }
        'photo-line-roi' {
            $panels = @(
                @{x=127; title='局部窗口'; count='39 行支持'; error='残差 1.484 px'; result='保留方向 82.053°'; ink='#146c66'},
                @{x=696; title='扩大纵向窗口'; count='82 行支持'; error='残差 17.062 px'; result='方向留空'; ink='#8b5627'}
            )
            foreach ($panel in $panels) {
                $x = $panel.x
                Write-Box $paint $x 124 457 177 '#ffffff' '#c6dbe8' 15
                Write-Label $paint $panel.title ($x+26) 139 400 34 25 $accent $true
                Write-Label $paint $panel.count ($x+26) 195 174 31 22 '#425c71' $true
                Write-Label $paint $panel.error ($x+202) 195 217 31 22 '#425c71' $true
                Write-Label $paint $panel.result ($x+26) 248 400 35 24 $panel.ink $true
            }
            Write-Line $paint 596 217 681 217 $accent 3 $true
        }
        'hsv-evidence' {
            $cards = @(
                @{x=103; title='双窗 · S ≥ 110'; count='8621 像素'; detail='主要位于红色物体'; ink='#146c66'},
                @{x=457; title='只留低窗 · S ≥ 110'; count='0 像素'; detail='空掩膜，质心留空'; ink='#425c71'},
                @{x=811; title='双窗 · S ≥ 30'; count='59823 像素'; detail='背景进入，质心偏移'; ink='#8b5627'}
            )
            foreach ($card in $cards) {
                $x = $card.x
                Write-Box $paint $x 129 342 168 '#ffffff' '#c6dbe8' 14
                Write-Label $paint $card.title ($x+20) 146 302 37 22 $accent $true
                Write-Label $paint $card.count ($x+20) 195 302 42 31 $card.ink $true
                Write-Label $paint $card.detail ($x+20) 252 302 32 21 '#425c71'
            }
        }
        'hexapod' {
            foreach ($frame in 0,1) {
                $center = 386 + 508 * $frame
                Write-Box $paint ($center-33) 156 66 87 '#d9ebef' $accent 17
                $feet=@(@(-116,150),@(-140,199),@(-116,247),@(116,150),@(140,199),@(116,247))
                for ($leg=0; $leg -lt 6; $leg++) {
                    $foot=$feet[$leg]
                    $active=($leg+$frame) % 2 -eq 0
                    $color=if($active){$accent}else{'#aabdc7'}
                    Write-Line $paint ($center + $(if($leg -lt 3){-28}else{28})) 200 ($center+$foot[0]) $foot[1] $color 5
                    Write-Dot $paint ($center+$foot[0]) $foot[1] 9 $color
                }
                Write-PanelLabel $paint $(if($frame -eq 0){'第一组支撑'}else{'第二组支撑'}) $center
            }
            Write-Line $paint 573 200 697 200 $accent 3 $true
        }
        'support-polygon' {
            $feet = @(@(-45,52),@(-56,0),@(-45,-52),@(45,52),@(56,0),@(45,-52))
            $scale = 1.2
            $panels = @(
                @{center=274; contacts=@(0,2,4); projection=0; label='跨两侧支撑 · +25.63 mm'; ink='#146c66'},
                @{center=640; contacts=@(0,1,2); projection=0; label='同侧支撑 · −45 mm'; ink='#aa444b'},
                @{center=1006; contacts=@(0,2,4); projection=-43; label='临边观察带 · +2 mm'; ink='#8b5627'}
            )
            foreach ($panel in $panels) {
                $center = $panel.center
                Write-Box $paint ($center - 139) 118 278 158 '#ffffff' '#d5c8e6' 12
                Write-Line $paint ($center-105) 199 ($center+105) 199 '#c6c7cf' 1.5 $false $true
                Write-Line $paint $center 265 $center 130 '#c6c7cf' 1.5 $false $true
                if ($panel.projection -eq -43) {
                    $edge = $center - 45 * $scale
                    Write-Box $paint ($edge - 4 * $scale) 135 (8 * $scale) 128 '#f7dec1' '#f7dec1' 1
                }
                $outline = foreach ($index in ($panel.contacts + @($panel.contacts[0]))) {
                    ,@(($center + $scale * $feet[$index][0]),(199 - $scale * $feet[$index][1]))
                }
                Write-Path $paint $outline $panel.ink 3.5
                for ($index = 0; $index -lt $feet.Count; $index++) {
                    $point = $feet[$index]
                    $isContact = $index -in $panel.contacts
                    $color = if ($isContact) { $panel.ink } else { '#ffffff' }
                    $edgeColor = if ($isContact) { $panel.ink } else { '#8b93a4' }
                    Write-Dot $paint ($center + $scale * $point[0]) (199 - $scale * $point[1]) 6.5 $color $edgeColor
                }
                $projection = $center + $scale * $panel.projection
                Write-Dot $paint $projection 199 8 '#fff8ed' '#23384f'
                Write-Line $paint ($projection-4) 199 ($projection+4) 199 '#23384f' 2
                Write-Line $paint $projection 195 $projection 203 '#23384f' 2
                Write-PanelLabel $paint $panel.label $center 282
            }
        }
        { $_ -in @('grid','course','slalom','penalty','sprint') } {
            Write-FieldIllustration $paint $kind $accent $tint
        }
        default {
            Write-RobotIllustration $paint $kind $accent $tint
        }
    }
}


function Write-FieldIllustration($paint, [string] $kind, [string] $accent, [string] $tint) {
    if ($kind -eq 'grid') {
        $left = 466
        $top = 126
        $size = 41
        Write-Box $paint 202 133 206 119 '#ffffff' '#cadde8' 14
        Write-Label $paint 'S' 221 151 30 32 19 $accent $true
        Write-Label $paint '起点' 264 148 122 30 19 '#425c71'
        Write-Label $paint 'T' 221 182 30 32 19 $accent $true
        Write-Label $paint '目标' 264 179 122 30 19 '#425c71'
        Write-Box $paint 224 216 18 16 '#9caab2' '' 3
        Write-Label $paint '不可通行' 264 209 122 30 19 '#425c71'
        foreach ($row in 0..3) {
            foreach ($col in 0..7) {
                $shade = if (($row -eq 1 -and $col -in 2,3) -or ($row -eq 2 -and $col -eq 5)) { '#9caab2' } else { '#ffffff' }
                Write-Box $paint ($left + $col * $size) ($top + $row * $size) 39 39 $shade '#ccdde8' 4
            }
        }
        $cells = @(@(0,3),@(1,3),@(2,3),@(3,3),@(4,3),@(4,2),@(4,1),@(4,0),@(5,0),@(6,0),@(7,0))
        $path = foreach ($cell in $cells) { ,@(($left + $cell[0] * $size + 20),($top + $cell[1] * $size + 20)) }
        Write-Path $paint $path $accent 4
        Write-Dot $paint ($left+20) ($top+143) 12 '#d4e9f4' $accent
        Write-Dot $paint ($left+307) ($top+20) 12 '#d4e9f4' $accent
        Write-Label $paint 'S' ($left+8) ($top+135) 24 20 13 $accent $true $true
        Write-Label $paint 'T' ($left+295) ($top+12) 24 20 13 $accent $true $true
        Write-Label $paint '可走路线' 849 160 220 36 25 $accent $true
        Write-Label $paint '转向前后朝向不同' 850 201 245 48 21 '#425c71'
        return
    }
    Write-Box $paint 167 136 944 124 '#f8fbfd' '#bdd4df' 15
    Write-Line $paint 228 146 228 252 '#9ab5c4' 3 $false $true
    Write-Line $paint 1039 146 1039 252 '#9ab5c4' 3 $false $true
    Write-PanelLabel $paint '起点' 228
    Write-PanelLabel $paint '终点' 1039
    switch ($kind) {
        'slalom' {
            $centers = 400,570,740,905
            foreach ($center in $centers) { Write-Dot $paint $center 197 12 '#c88d46' '#9a672e' }
            Write-Path $paint @(@(228,205),@(319,206),@(376,163),@(449,162),@(530,231),@(602,232),@(706,163),@(779,161),@(865,230),@(944,227),@(998,199)) $accent 5
            Write-Line $paint 998 199 1038 199 $accent 4 $true
            Write-PanelLabel $paint '逐段绕行并核对回归位置' 638
        }
        'penalty' {
            Write-Line $paint 311 197 939 197 '#9bb6c4' 2 $false $true
            Write-Dot $paint 478 180 10 $accent
            Write-Dot $paint 666 221 19 '#c34449'
            Write-Line $paint 478 197 478 252 '#afc5cc' 2 $false $true
            Write-Line $paint 668 197 668 252 '#afc5cc' 2 $false $true
            Write-Line $paint 492 242 646 242 $accent 3 $true
            Write-PanelLabel $paint '球心对参考位置的偏差' 609
        }
        'sprint' {
            Write-Line $paint 244 197 1034 197 $accent 4 $true
            foreach ($point in 321,498,676,853,989) {
                Write-Dot $paint $point 197 10 '#ffffff' $accent
                Write-Line $paint $point 214 $point 241 '#b1c8d6' 2
            }
            Write-PanelLabel $paint '同一部位沿全程轨迹过线' 636
        }
        default {
            Write-Dot $paint 470 210 16 '#c88d46'
            Write-Dot $paint 740 177 16 '#c88d46'
            Write-Path $paint @(@(229,200),@(400,201),@(450,170),@(548,168),@(613,223),@(776,227),@(831,199),@(992,199)) $accent 4
            Write-Line $paint 991 199 1038 199 $accent 4 $true
            Write-PanelLabel $paint '每一段都对应清楚的触发与结果' 635
        }
    }
}

function Write-RobotIllustration($paint, [string] $kind, [string] $accent, [string] $tint) {
    switch ($kind) {
        { $_ -in @('robot','embodied','sim') } {
            Write-Box $paint 598 137 86 43 '#ffffff' $accent 12
            Write-Dot $paint 625 157 4 $accent
            Write-Dot $paint 656 157 4 $accent
            Write-Box $paint 586 190 112 39 $tint $accent 10
            Write-Path $paint @(@(583,196),@(548,210),@(524,232)) $accent 5
            Write-Path $paint @(@(701,196),@(735,210),@(759,232)) $accent 5
            Write-Path $paint @(@(602,231),@(593,252),@(569,259)) $accent 5
            Write-Path $paint @(@(682,231),@(691,252),@(715,259)) $accent 5
            foreach ($joint in @(@(548,210),@(735,210),@(593,252),@(691,252))) {
                Write-Dot $paint $joint[0] $joint[1] 6 '#ffffff' $accent
            }
            $left = if ($kind -eq 'sim') { '仿真观测' } elseif ($kind -eq 'embodied') { '传感与判断' } else { '动作或步态' }
            $right = if ($kind -eq 'sim') { '动作与新状态' } elseif ($kind -eq 'embodied') { '执行并复核' } else { '实机观察' }
            Write-Box $paint 200 174 228 68 '#ffffff' '#bfd5e3' 11
            Write-Box $paint 850 174 228 68 '#ffffff' '#bfd5e3' 11
            Write-Label $paint $left 204 192 220 46 23 $accent $true $true
            Write-Label $paint $right 854 192 220 46 23 $accent $true $true
            Write-Line $paint 447 207 503 207 $accent 3 $true
            Write-Line $paint 773 207 830 207 $accent 3 $true
            Write-PanelLabel $paint '可观察的输入' 316
            Write-PanelLabel $paint '被验证的状态' 965
        }
        'evidence' {
            foreach ($frame in 0..2) {
                $left=164 + $frame*333
                Write-Box $paint $left 148 249 105 '#ffffff' '#bfd5e3' 12
                [int] $base=$left+43
                if ($frame -eq 0) {
                    Write-Path $paint @(@($base,229),@(($base+46),192),@(($base+90),192),@(($base+124),169),@(($base+154),169)) $accent 3
                } else {
                    Write-Line $paint $base 224 ($base+159) 224 '#b7cdd5' 2
                    Write-Dot $paint ($base+38+$frame*29) (200-$frame*4) 13 $tint $accent
                    Write-Line $paint ($base+38+$frame*29) 209 ($base+38+$frame*29) 220 $accent 3
                }
                Write-PanelLabel $paint (@('开始条件','过程证据','结束状态')[$frame]) ($left+125)
                if($frame -lt 2){Write-Line $paint ($left+264) 204 ($left+310) 204 $accent 3 $true}
            }
        }
        'decision' {
            Write-Box $paint 164 165 270 74 '#ffffff' '#bfd5e3' 11
            Write-Label $paint '观测值' 170 183 257 32 24 $accent $true $true
            Write-Label $paint '可见性・偏差・距离' 170 213 257 24 15 '#425c71' $false $true
            Write-Line $paint 456 202 526 202 $accent 3 $true
            Write-Dot $paint 550 202 8 $accent
            Write-Path $paint @(@(550,202),@(583,202),@(583,157),@(617,157)) $accent 3
            Write-Path $paint @(@(550,202),@(583,202),@(583,246),@(617,246)) $accent 3
            foreach($option in @(@(627,132,'找球','目标不可见'),@(854,132,'转向','超出偏差范围'),@(627,218,'前进','对正但尚未到达'),@(854,218,'停止','达到终止条件'))) {
                Write-Box $paint $option[0] $option[1] 204 59 '#ffffff' '#bfd5e3' 11
                Write-Label $paint $option[2] ($option[0]+12) ($option[1]+7) 54 31 19 $accent $true
                Write-Label $paint $option[3] ($option[0]+62) ($option[1]+17) 135 35 15 '#425c71'
            }
            Write-PanelLabel $paint '满足条件后只执行一项动作' 853 287
        }
        'experiment' {
            Write-Box $paint 181 147 918 107 '#ffffff' '#bfd5e3' 10
            foreach($line in 1..6){Write-Line $paint (228+$line*113) 160 (228+$line*113) 240 '#dce8ee' 1}
            Write-Path $paint @(@(231,222),@(330,198),@(431,207),@(533,184),@(635,198),@(738,179),@(843,185),@(943,167),@(1045,176)) $accent 4
            Write-Path $paint @(@(231,224),@(330,220),@(431,211),@(533,216),@(635,204),@(738,202),@(843,187),@(943,188),@(1045,187)) '#8680a5' 3 $true
            Write-PanelLabel $paint '固定条件进行前后对照' 640
        }
    }
}

function Get-Palette([string] $kind) {
    if ($kind -in @('vision','line','yolo','slalom','penalty','sprint','course')) { return @('#146c5c','#edf7f3') }
    if ($kind -in @('robot','ros','hexapod','support-polygon','twist-evidence','sim','embodied','evidence')) { return @('#654695','#f4effb') }
    if ($kind -eq 'battery') { return @('#855615','#fcf5e8') }
    @('#225a8d','#edf5fc')
}

foreach ($id in $lessons.Keys) {
    $diagram = $lessons[$id].diagram
    $accent, $tint = Get-Palette $diagram.kind
    $bitmap = [Drawing.Bitmap]::new(1280, 512)
    $paint = [Drawing.Graphics]::FromImage($bitmap)
    try {
        $paint.Clear((Get-Color '#fdfefe'))
        $paint.SmoothingMode = [Drawing.Drawing2D.SmoothingMode]::AntiAlias
        $paint.TextRenderingHint = [Drawing.Text.TextRenderingHint]::AntiAliasGridFit
        Write-Box $paint 29 24 1222 310 $tint '#d6e4ed' 28
        for ($line=1; $line -le 11; $line++) {
            $x = 94 + $line * 93
            Write-Line $paint $x 113 $x 306 '#dbe8f0' 1
        }
        foreach ($y in 124,161,198,235,272,309) {
            Write-Line $paint 57 $y 1223 $y '#dbe8f0' 1
        }
        Write-Label $paint $diagram.title 58 47 1160 58 35 '#19324a' $true
        Write-Illustration $paint $diagram.kind $accent $tint

        $count = $diagram.nodes.Count
        $gap = 26
        $x0 = 29
        $width = (1222 - ($count-1) * $gap) / $count
        for ($i=0; $i -lt $count; $i++) {
            $left = $x0 + $i * ($width+$gap)
            $fontSize = if ($count -gt 4) { 22 } else { 24 }
            $node = $diagram.nodes[$i]
            Write-Box $paint $left 353 $width 111 '#ffffff' '#cddde8' 15
            Write-Label $paint $node.title ($left+15) 372 ($width-30) 36 $fontSize '#19324a' $true
            Write-Label $paint $node.detail ($left+15) 416 ($width-30) 44 18 '#4b6375'
            $showArrow = $diagram.layout -ne 'compare'
            if ($diagram.layout -eq 'decision') {
                $showArrow = $diagram.kind -ne 'decision' -and $i -lt ($count-2)
            }
            if ($i -lt $count-1 -and $showArrow) {
                Write-Line $paint ($left+$width+3) 407 ($left+$width+$gap-3) 407 $accent 2 $true
            }
            if ($diagram.layout -eq 'compare') {
                Write-Line $paint ($left+15) 402 ($left+49) 402 $accent 2
            }
        }
        if ($diagram.layout -eq 'decision' -and $diagram.kind -ne 'decision') {
            $decisionX = $x0 + ($count-3)*($width+$gap) + $width/2
            $finalX = $x0 + ($count-1)*($width+$gap) + $width/2
            Write-Path $paint @(,@($decisionX,469); ,@($decisionX,490); ,@($finalX,490); ,@($finalX,469)) '#a66d43' 2 $true
            Write-Line $paint $finalX 489 $finalX 471 '#a66d43' 2 $true
        }
        if ($diagram.layout -eq 'loop') {
            Write-Path $paint @(@(1132,470),@(1132,490),@(166,490),@(166,470)) $accent 2 $true
            Write-Line $paint 166 485 166 472 $accent 2 $true
        }
        $bitmap.Save((Join-Path $output ($id + '.png')), [Drawing.Imaging.ImageFormat]::Png)
    } finally {
        $paint.Dispose()
        $bitmap.Dispose()
    }
}
Write-Output ('已生成 ' + $lessons.Count + ' 张关卡原理图')

