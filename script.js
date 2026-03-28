class MusicGallery {
    constructor() {
        this.albums = [];
        this.currentAlbumIndex = 0;
        this.currentTrackIndex = 0;
        this.isPlaying = false;
        this.audio = document.getElementById('audioPlayer');
        this.loadingDurations = new Set(); // 防止重复请求
        
        this.init();
    }
    
    async init() {
        await this.loadData();
        this.bindEvents();
        this.renderAlbum();
    }
    
    async loadData() {
        try {
            const response = await fetch('data.json');
            const data = await response.json();
            this.albums = data.albums;
            this.applyTheme();
        } catch (error) {
            console.error('加载数据失败:', error);
            this.albums = this.getDefaultData();
            this.applyTheme();
        }
    }
    
    getDefaultData() {
        return [];
    }
    
    getBrightness(hex) {
        const cleanHex = hex.replace('#', '');
        if (cleanHex.length !== 6) return 255; // 默认亮色
        const r = parseInt(cleanHex.slice(0, 2), 16);
        const g = parseInt(cleanHex.slice(2, 4), 16);
        const b = parseInt(cleanHex.slice(4, 6), 16);
        return (r * 299 + g * 587 + b * 114) / 1000;
    }
    
    applyTheme() {
        const album = this.albums[this.currentAlbumIndex];
        const color = album.themeColor || '#ffffff';
        
        document.body.style.backgroundColor = color;
        
        const brightness = this.getBrightness(color);
        const isDark = brightness < 150;
        
        document.body.classList.toggle('dark-theme', isDark);
        
        // 强制刷新 CSS 变量，确保进度条和按钮颜色正确
        const root = document.documentElement;
        if (isDark) {
            root.style.setProperty('--progress-fill', '#ffffff');
            root.style.setProperty('--accent', '#ffffff');
            root.style.setProperty('--text-primary', '#f0f0f0');
            root.style.setProperty('--text-secondary', '#cccccc');
            root.style.setProperty('--text-muted', '#999999');
        } else {
            root.style.setProperty('--progress-fill', '#333333');
            root.style.setProperty('--accent', '#333333');
            root.style.setProperty('--text-primary', '#1a1a1a');
            root.style.setProperty('--text-secondary', '#666666');
            root.style.setProperty('--text-muted', '#999999');
        }
    }
    
    bindEvents() {
        document.getElementById('prevBtn').addEventListener('click', () => this.prevAlbum());
        document.getElementById('nextBtn').addEventListener('click', () => this.nextAlbum());
        document.getElementById('playBtn').addEventListener('click', () => this.togglePlay());
        
        this.audio.addEventListener('timeupdate', () => this.updateProgress());
        this.audio.addEventListener('loadedmetadata', () => this.onCurrentTrackLoaded());
        this.audio.addEventListener('ended', () => this.nextTrack());
        // 忽略服务器端的 Connection Reset 错误，这是浏览器正常行为
        this.audio.addEventListener('error', (e) => {
            if (this.audio.error.code === MediaError.MEDIA_ERR_ABORTED) {
                // 用户切换歌曲导致的中断，忽略
                return;
            }
            console.warn('音频加载错误:', this.audio.error);
        });
        
        document.getElementById('progressBar').addEventListener('click', (e) => this.seek(e));
    }
    
    onCurrentTrackLoaded() {
        this.updateDuration();
        // 缓存当前播放曲目的时长到数据源，以便下次切换回来直接显示
        const track = this.albums[this.currentAlbumIndex].tracks[this.currentTrackIndex];
        if (track && !track.duration) {
            track.duration = this.formatTime(this.audio.duration);
            this.updateTrackDurationInList();
        }
    }
    
    // 关键功能：预加载列表中所有曲目的时长
    preloadDurations() {
        const album = this.albums[this.currentAlbumIndex];
        if (!album) return;

        album.tracks.forEach((track, index) => {
            if (track.duration && track.duration !== '--:--') return; // 已有时长则跳过
            if (this.loadingDurations.has(track.src)) return; // 正在加载则跳过
            
            this.loadingDurations.add(track.src);
            
            const tempAudio = new Audio();
            tempAudio.preload = 'metadata'; // 只加载元数据，不加载音频流
            tempAudio.src = track.src;
            
            tempAudio.addEventListener('loadedmetadata', () => {
                const durationStr = this.formatTime(tempAudio.duration);
                track.duration = durationStr;
                
                // 更新 DOM
                this.updateSpecificTrackDuration(index, durationStr);
                
                // 清理
                tempAudio.src = '';
                tempAudio.load();
                this.loadingDurations.delete(track.src);
            }, { once: true });
            
            tempAudio.addEventListener('error', () => {
                this.loadingDurations.delete(track.src);
                // 失败则显示 --:--
                this.updateSpecificTrackDuration(index, '--:--');
            }, { once: true });
        });
    }
    
    updateSpecificTrackDuration(index, durationStr) {
        const items = document.querySelectorAll('.track-item');
        if (items[index]) {
            const durationEl = items[index].querySelector('.track-duration');
            if (durationEl) {
                durationEl.textContent = durationStr;
            }
        }
    }
    
    updateTrackDurationInList() {
        // 用于更新当前播放曲目在列表中的显示（如果之前没加载出来）
        this.updateSpecificTrackDuration(this.currentTrackIndex, this.formatTime(this.audio.duration));
    }
    
    renderAlbum() {
        const album = this.albums[this.currentAlbumIndex];
        if (!album) return;
        
        document.getElementById('coverImg').src = album.cover;
        document.getElementById('albumTitle').textContent = album.title;
        
        const trackList = document.getElementById('trackList');
        trackList.innerHTML = '';
        
        album.tracks.forEach((track, index) => {
            const item = document.createElement('div');
            item.className = 'track-item';
            if (index === this.currentTrackIndex) item.classList.add('active');
            
            // 初始显示缓存的时长，或者 --:--
            const displayDuration = track.duration || '--:--';
            
            item.innerHTML = `
                <span class="track-number">${String(index + 1).padStart(2, '0')}</span>
                <span class="track-name">${track.name}</span>
            `;
            
            item.addEventListener('click', () => this.playTrack(index));
            trackList.appendChild(item);
        });
        
        this.applyTheme();
        this.updateCurrentTrackInfo();
        
        // 触发时长预加载
        this.preloadDurations();
    }
    
    playTrack(index) {
        if (index === this.currentTrackIndex && !this.audio.paused) {
            // 点击当前正在播放的曲目，暂停
            this.togglePlay();
            return;
        }

        this.currentTrackIndex = index;
        const track = this.albums[this.currentAlbumIndex].tracks[index];
        
        this.audio.src = track.src;
        this.audio.load();
        
        const playPromise = this.audio.play();
        if (playPromise !== undefined) {
            playPromise.then(() => {
                this.isPlaying = true;
                this.updatePlayButton();
                this.updateActiveTrack();
                this.updateCurrentTrackInfo();
            }).catch(error => {
                // 自动播放被阻止或未交互，状态设为暂停但高亮曲目
                this.isPlaying = false;
                this.updatePlayButton();
                this.updateActiveTrack();
                this.updateCurrentTrackInfo();
            });
        }
    }
    
    togglePlay() {
        if (!this.audio.src) {
            this.playTrack(0);
            return;
        }

        if (this.audio.paused) {
            this.audio.play().then(() => {
                this.isPlaying = true;
                this.updatePlayButton();
            }).catch(() => {
                this.isPlaying = false;
                this.updatePlayButton();
            });
        } else {
            this.audio.pause();
            this.isPlaying = false;
            this.updatePlayButton();
        }
    }
    
    updatePlayButton() {
        document.getElementById('playBtn').textContent = this.isPlaying ? '⏸' : '▶';
    }
    
    updateActiveTrack() {
        const items = document.querySelectorAll('.track-item');
        items.forEach((item, index) => {
            item.classList.toggle('active', index === this.currentTrackIndex);
        });
    }
    
    updateCurrentTrackInfo() {
        const track = this.albums[this.currentAlbumIndex].tracks[this.currentTrackIndex];
        document.getElementById('currentTrack').textContent = track ? track.name : '';
    }
    
    updateProgress() {
        if (this.audio.duration) {
            const progress = (this.audio.currentTime / this.audio.duration) * 100;
            document.getElementById('progressFill').style.width = `${progress}%`;
            document.getElementById('currentTime').textContent = this.formatTime(this.audio.currentTime);
        }
    }
    
    updateDuration() {
        if (this.audio.duration && !isNaN(this.audio.duration)) {
            document.getElementById('duration').textContent = this.formatTime(this.audio.duration);
        }
    }
    
    seek(e) {
        if (!this.audio.duration) return;
        const progressBar = document.getElementById('progressBar');
        const rect = progressBar.getBoundingClientRect();
        const pos = (e.clientX - rect.left) / rect.width;
        this.audio.currentTime = Math.max(0, Math.min(pos * this.audio.duration, this.audio.duration));
    }
    
    nextTrack() {
        const tracks = this.albums[this.currentAlbumIndex].tracks;
        if (this.currentTrackIndex < tracks.length - 1) {
            this.playTrack(this.currentTrackIndex + 1);
        } else {
            this.isPlaying = false;
            this.updatePlayButton();
            this.audio.currentTime = 0;
            this.updateProgress();
        }
    }
    
    prevAlbum() {
        if (this.currentAlbumIndex > 0) {
            this.currentAlbumIndex--;
            this.currentTrackIndex = 0;
            this.stopAndReset();
            this.renderAlbum();
        }
    }
    
    nextAlbum() {
        if (this.currentAlbumIndex < this.albums.length - 1) {
            this.currentAlbumIndex++;
            this.currentTrackIndex = 0;
            this.stopAndReset();
            this.renderAlbum();
        }
    }
    
    stopAndReset() {
        this.audio.pause();
        this.audio.src = '';
        this.audio.load(); // 释放资源
        this.isPlaying = false;
        this.updatePlayButton();
    }
    
    formatTime(seconds) {
        if (!seconds || isNaN(seconds) || seconds === Infinity) return '--:--';
        const mins = Math.floor(seconds / 60);
        const secs = Math.floor(seconds % 60);
        return `${mins}:${String(secs).padStart(2, '0')}`;
    }
}

document.addEventListener('DOMContentLoaded', () => {
    new MusicGallery();
});