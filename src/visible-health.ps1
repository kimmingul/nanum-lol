$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing, System.Runtime.WindowsRuntime
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
public static class Nameplates {
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    public static bool IsolateDigits(Bitmap bitmap, int contextWidth) {
        var rect = new Rectangle(0,0,bitmap.Width,bitmap.Height);
        var image = bitmap.LockBits(rect, ImageLockMode.ReadWrite, PixelFormat.Format32bppArgb);
        var pixels = new int[rect.Width*rect.Height];
        try {
            Marshal.Copy(image.Scan0,pixels,0,pixels.Length);
            int brightColor=0;
            for (int i=0;i<pixels.Length;i++) {
                int p=pixels[i];
                int value=Math.Min(R(p),Math.Min(G(p),B(p)));
                if (contextWidth!=0 && i%rect.Width>=contextWidth &&
                    Math.Max(R(p),Math.Max(G(p),B(p)))>=145 && Math.Max(R(p),Math.Max(G(p),B(p)))-value>=55) brightColor++;
                pixels[i]=value>=165 ? unchecked((int)0xff000000) : -1;
            }
            Marshal.Copy(pixels,0,image.Scan0,pixels.Length);
            return contextWidth==0 || brightColor*5 <= (rect.Width-contextWidth)*rect.Height;
        } finally { bitmap.UnlockBits(image); }
    }
    public sealed class Plate {
        public Rectangle Name;
        public bool Enemy;
        public int Percent;
    }
    public sealed class Portrait {
        public string Name;
        public int[] Pixels;
        public Portrait(string name, string encoded) {
            Name=name;
            using (var stream=new System.IO.MemoryStream(Convert.FromBase64String(encoded)))
            using (var original=new Bitmap(stream))
            using (var bitmap=new Bitmap(original,120,120)) {
                Pixels=new int[120*120];
                for (int y=0;y<120;y++) for (int x=0;x<120;x++) Pixels[y*120+x]=bitmap.GetPixel(x,y).ToArgb();
            }
        }
    }
    public sealed class AllyHealth {
        public string Name;
        public int Percent;
    }
    public static List<Plate> Find(Bitmap bitmap, List<Portrait> portraits, List<AllyHealth> allies) {
        var list = new List<Plate>();
        int w = bitmap.Width, h = bitmap.Height;
        var image = bitmap.LockBits(new Rectangle(0,0,w,h), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
        var pixels = new int[w*h];
        try { Marshal.Copy(image.Scan0, pixels, 0, pixels.Length); }
        finally { bitmap.UnlockBits(image); }
        if (portraits.Count>0) FindAllies(pixels,w,h,portraits,allies);
        for (int y=32; y<h-20; y++) {
            int right = 0;
            for (int x=30; x<w-30; x++) {
                if (!Dark(pixels[y*w+x])) continue;
                int left = x;
                while (x<w-10 && Dark(pixels[y*w+x])) x++;
                int width = x-left;
                if (width<65 || width>220 || left<right) continue;
                int center = left+width/2;
                if (!Frame(pixels[(y-2)*w+center]) || !Frame(pixels[(y-2)*w+left+width/4]) ||
                    !Frame(pixels[(y-2)*w+left+3*width/4])) continue;
                if (!Frame(pixels[(y+7)*w+x+1])) continue;
                int step = Math.Max(4,width/19);
                int best = 0, side = 0, consistent = 0;
                for (int j=step; j<=step+4; j++) {
                    int start=left, last=left-1, count=0, rowSide=0;
                    for (;start<left+6;start++) { rowSide=Fill(pixels[(y+j)*w+start]); if (rowSide!=0) break; }
                    if (rowSide==0) continue;
                    for (int k=start;k<x;k++) {
                        if (Fill(pixels[(y+j)*w+k])==rowSide) { last=k; count++; }
                        else if (k-last>4) break;
                    }
                    int length=last-start+1;
                    if (length<5 || count*5<length*4) continue;
                    if (side==0) { side=rowSide; best=length; }
                    if (side==rowSide && Math.Abs(best-length)<=4) { consistent++; best=Math.Max(best,length); }
                }
                if (consistent<3) continue;
                int pct=Math.Max(1,Math.Min(100,(int)Math.Round(100.0*best/width)));
                int textHeight=Math.Max(15,width/5);
                list.Add(new Plate { Name=new Rectangle(left-12,y-textHeight-3,width+17,textHeight), Enemy=side==1, Percent=pct });
                right=x;
                if (list.Count>=20) return list;
            }
        }
        return list;
    }
    static void FindAllies(int[] pixels, int w, int h, List<Portrait> refs, List<AllyHealth> result) {
        var hits=new List<Rectangle>();
        var sample=new int[49];
        int sideWidth=Math.Min(w/3,h/2);
        for (int y=h/2;y<h*19/20;y++) {
            for (int x=0;x<w;x++) {
                if (x==sideWidth) x=w-sideWidth;
                if (!Gold(pixels[y*w+x])) continue;
                int left=x;
                while (x<w && Gold(pixels[y*w+x])) x++;
                int width=x-left;
                if (width<32 || width>135 || y<width || x>=w) continue;
                int probe=y+Math.Max(3,width/9);
                if (!Gold(pixels[probe*w+left+1]) || !Gold(pixels[probe*w+x-2])) continue;
                int low=left+Math.Max(2,(int)Math.Round(width*.071)), high=x-Math.Max(2,(int)Math.Round(width*.043));
                int end=low;
                while (end<high && HudGreen(pixels[probe*w+end])) end++;
                if (end-low<2) continue;
                int dark=0;
                for (int i=end;i<high;i++) if (R(pixels[probe*w+i])<45 && G(pixels[probe*w+i])<45) dark++;
                if (dark+2<high-end) continue;
                var box=new Rectangle(left,y,width,Math.Max(6,width/4));
                if (hits.Exists(hit=>hit.IntersectsWith(box))) continue;
                int cx=left+width/2, cy=y-(int)Math.Round(width*.44);
                for (int j=-3;j<=3;j++) for (int i=-3;i<=3;i++)
                    sample[(j+3)*7+i+3]=pixels[(cy+(int)Math.Round(j*width*.087))*w+cx+(int)Math.Round(i*width*.087)];
                string name=null;
                int best=int.MaxValue, second=int.MaxValue;
                foreach (var portrait in refs) {
                    int score=Score(sample,portrait.Pixels);
                    if (score<best) { second=best; best=score; name=portrait.Name; }
                    else if (score<second) second=score;
                }
                if (best>34*147 || second-best<10*147 || (long)second*4<(long)best*5) continue;
                hits.Add(box);
                result.Add(new AllyHealth { Name=name, Percent=(int)Math.Round(100.0*(end-low)/(high-low)) });
            }
        }
    }
    static int Score(int[] sample,int[] reference) {
        int best=int.MaxValue;
        for (int step=6;step<=11;step++) for (int dy=-9;dy<=9;dy+=3) for (int dx=-6;dx<=6;dx+=3) {
            int sum=0;
            for (int j=0;j<7 && sum<best;j++) for (int i=0;i<7;i++) {
                int a=sample[j*7+i],b=reference[(60+dy+(j-3)*step)*120+60+dx+(i-3)*step];
                sum+=Math.Abs(R(a)-R(b))+Math.Abs(G(a)-G(b))+Math.Abs(B(a)-B(b));
            }
            if (sum<best) best=sum;
        }
        return best;
    }
    static bool Gold(int p) { return R(p)>=95 && G(p)>=68 && R(p)-G(p)>=19 && G(p)-B(p)>=25; }
    static bool HudGreen(int p) { return G(p)>=95 && G(p)-R(p)>=62 && G(p)-B(p)>=47; }
    static int R(int p) { return (p>>16)&255; }
    static int G(int p) { return (p>>8)&255; }
    static int B(int p) { return p&255; }
    static bool Dark(int p) { return R(p)<24 && G(p)<25 && B(p)<30; }
    static bool Frame(int p) { return R(p)>=40 && R(p)<=115 && Math.Abs(R(p)-G(p))<=18 && Math.Abs(R(p)-B(p))<=20; }
    static int Fill(int p) {
        int r=R(p),g=G(p),b=B(p);
        if (r>=145 && g>=23 && r-g>=58 && r-b>=60) return 1;
        if (g>=115 && g-r>=38 && g-b>=25 || b>=120 && g>=90 && g-r>=38 && b-r>=55) return 2;
        return 0;
    }
}
'@
[void][Nameplates]::SetProcessDPIAware()
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Foundation, ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.SoftwareBitmap, Windows.Foundation, ContentType=WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType=WindowsRuntime]
$null = [Windows.Media.Ocr.OcrResult, Windows.Foundation, ContentType=WindowsRuntime]
$null = [Windows.Globalization.Language, Windows.Foundation, ContentType=WindowsRuntime]
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.IsGenericMethodDefinition -and $_.GetGenericArguments().Count -eq 1 -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' } | Select-Object -First 1
function Await-Result($operation, $type) {
    $task = $asTask.MakeGenericMethod($type).Invoke($null, @($operation))
    $task.GetAwaiter().GetResult()
}
$engines = @([Windows.Media.Ocr.OcrEngine]::AvailableRecognizerLanguages | ForEach-Object { [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($_) })
function Read-Region($bitmap, $region, $digits = $false, $numberContext = $false) {
    $padding = if ($numberContext) { 95 } else { 0 }
    $scaled = [Drawing.Bitmap]::new($region.Width*3+$padding, $region.Height*3)
    $graphics = [Drawing.Graphics]::FromImage($scaled)
    $memory = [IO.MemoryStream]::new()
    try {
        $graphics.DrawImage($bitmap, [Drawing.Rectangle]::new($padding,0,$region.Width*3,$scaled.Height), $region, [Drawing.GraphicsUnit]::Pixel)
        if ($numberContext) {
            $font = [Drawing.Font]::new('Arial', [float]($scaled.Height*.60), [Drawing.GraphicsUnit]::Pixel)
            try { $graphics.DrawString('99', $font, [Drawing.Brushes]::White, 0, [float]($scaled.Height*.18)) }
            finally { $font.Dispose() }
        }
        if ($digits -and -not [Nameplates]::IsolateDigits($scaled, $padding)) { return }
        $scaled.Save($memory,[Drawing.Imaging.ImageFormat]::Png)
        $memory.Position = 0
        $stream = [System.IO.WindowsRuntimeStreamExtensions]::AsRandomAccessStream($memory)
        try {
            $decoder = Await-Result ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
            $software = Await-Result ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
            try {
                foreach ($engine in $engines) {
                    $ocr = Await-Result ($engine.RecognizeAsync($software)) ([Windows.Media.Ocr.OcrResult])
                    foreach ($textLine in $ocr.Lines) { $textLine.Text }
                }
            } finally { $software.Dispose() }
        } finally { $stream.Dispose() }
    } finally { $memory.Dispose(); $graphics.Dispose(); $scaled.Dispose() }
}
[Console]::InputEncoding = [Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
[Console]::WriteLine('{"ready":true}')
$portraits = [Collections.Generic.List[Nameplates+Portrait]]::new()
while ($null -ne ($line = [Console]::ReadLine())) {
    $results = @()
    try {
        $request = ConvertFrom-Json $line
        if ($request.PSObject.Properties['portraits']) {
            $portraits.Clear()
            foreach ($portrait in $request.portraits) {
                $portraits.Add([Nameplates+Portrait]::new($portrait.name, $portrait.image))
            }
        }
        if ($request.file) { $bitmap = [Drawing.Bitmap]::new([string]$request.file) }
        else {
            $bitmap = [Drawing.Bitmap]::new($request.width, $request.height, [Drawing.Imaging.PixelFormat]::Format32bppArgb)
            $graphics = [Drawing.Graphics]::FromImage($bitmap)
            try { $graphics.CopyFromScreen($request.x, $request.y, 0, 0, $bitmap.Size) }
            finally { $graphics.Dispose() }
        }
        try {
            $allies = [Collections.Generic.List[Nameplates+AllyHealth]]::new()
            $plates = [Nameplates]::Find($bitmap, $portraits, $allies)
            foreach ($ally in $allies) { $results += @{ name=$ally.Name; hud=$true; percent=$ally.Percent } }
            foreach ($plate in $plates) {
                foreach ($text in Read-Region $bitmap $plate.Name) {
                    $results += @{ name=$text; enemy=$plate.Enemy; percent=$plate.Percent }
                }
            }
            if ($request.maxHealth -gt 0) {
                $height = $bitmap.Height
                $hud = [Drawing.Rectangle]::new([int]($bitmap.Width/2 - $height*.16), [int]($height*.949),
                    [int]($height*.205), [int]($height*.020))
                foreach ($text in Read-Region $bitmap $hud $true) {
                    if ($text -notmatch '^\s*(\d{1,5})\s*/\s*(\d{1,5})(?:\s*\+[\d.]+)?\s*$') { continue }
                    $current = [int]$Matches[1]
                    $max = [int]$Matches[2]
                    if ($max -ne $request.maxHealth -or $current -gt $max) { continue }
                    $results += @{ self=$true; percent=[int][Math]::Round(100.0*$current/$max) }
                    if ($current -le 0) { break }
                    for ($slot = 1; $slot -le 2; $slot++) {
                        # The two compact order icons sit to the right of the ability row.
                        $centerX = $bitmap.Width/2 + $height*(.061 + ($slot-1)*.047)
                        $region = [Drawing.Rectangle]::new([int]($centerX-$height*.016), [int]($height*.884),
                            [int]($height*.032), [int]($height*.024))
                        foreach ($seconds in Read-Region $bitmap $region $true $true) {
                            # Numeric context helps Windows OCR retain a lone cooldown digit.
                            if (($seconds -replace '\s','') -match '^99(?:[1-9]\d{0,2}|[0-9][.,][0-9])$') {
                                $results += @{ cooldownSlot=$slot }
                                break
                            }
                        }
                    }
                    break
                }
            }
        } finally { $bitmap.Dispose() }
    } catch { [Console]::Error.WriteLine($_.Exception.GetType().Name) }
    [Console]::WriteLine((ConvertTo-Json -InputObject $results -Compress))
}
