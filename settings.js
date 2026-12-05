class SettingsManager {
    constructor() {
        this.settings = this.loadSettings();
        this.currentAction = null;
        this.ws = null;
        this.controller = new AbortController();
        this.telemetryFromESP = false;
        this.calibrationStep = 0;
        this.calibrationValues = { calCenter: null, calMax: null, calMin: null };
        this.ledStates = { hazard: false, leftSignal: false, rightSignal: false };

        this.init();
    }

    init() {
        this.setupFullscreenOverlay();
        this.setupNavigation();
        this.setupDeepLinking();
        this.setupSliders();
        this.setupToggles();
        this.setupThemes();
        this.setupLEDControls();
        this.setupCarControls();
        this.setupSoundControls();
        this.setupBatteryControls();
        this.setupHexInputs();
        this.setupPneumatics();
        this.applySettings();
        this.setupWebSocket();
        this.setupCleanClose();
        this.updateCurrentTime();
        this.handleRoute();
        this.setupScrollAnimation();
        if (!document.querySelector('.settings-section.active')) {
            this.showSection('drift');
        }
        this.initSystemInfo();
    }

    setupFullscreenOverlay() {
        const old = document.getElementById("fullscreen-overlay");
        if (old) old.style.display = "none";
        if (window.Fs) Fs.gate();            // mandatory fullscreen; skipped when embedded in the dashboard
    }

    setupCleanClose() {
        const cleanClose = () => {
            try {
                if (this.ws && this.ws.readyState === WebSocket.OPEN) {
                    this.ws.close(1000, "page-unload");
                }
            } catch(e) {
                console.error('Error closing WebSocket:', e);
            }

            try {
                this.controller.abort();
                this.controller = new AbortController();
            } catch(e) {
                console.error('Error aborting controller:', e);
            }
        };

        window.addEventListener("beforeunload", cleanClose);
        window.addEventListener("pagehide", cleanClose);
        document.addEventListener("visibilitychange", () => {
            if (document.visibilityState === "hidden") cleanClose();
        });

        document.querySelectorAll("a").forEach(a => {
            a.addEventListener("click", () => {
                cleanClose();
            });
        });
    }

    loadSettings() {
        const defaultSettings = {
            sensorSensitivity: 5,
            joystickSensitivity: 7,
            servoSpeed: 6,
            servoOffset: 0,
            theme: 'auto',
            handbrake: false,
            engineVolume: 75,
            driftAssist: false,
            engineSound: 'v8_deep',
            hornSound: 'classic_horn',
            turboSound: false,
            turboFlutter: false,
            pneumaticDump: false,
            turnDemoSound: false,
            batteryType: 'lipo_3s',
            lowBatteryAlert: true,
            batterySaverMode: false,
            autoLights: false,
            autoHazard: false,
            frontSuspension: 7,
            rearSuspension: 7,
            radioByte1: 'FF',
            radioByte2: 'FF',
            radioByte3: '12',
            radioByte4: '00',
            radioByte5: '00'
        };

        const saved = localStorage.getItem('carSettings');
        return saved ? { ...defaultSettings, ...JSON.parse(saved) } : defaultSettings;
    }

    saveSettings() {
        try {
            localStorage.setItem('carSettings', JSON.stringify(this.settings));
            if (this.ws && this.ws.readyState === WebSocket.OPEN) {
                this.sendToESP({ action: 'syncSettings', settings: this.settings });
            }
        } catch (e) {
            console.error('Save settings error', e);
        }
    }

    setupNavigation() {
        const navItems = document.querySelectorAll('.nav-item');

        navItems.forEach(item => {
            item.addEventListener('click', () => {
                const section = item.dataset.section;
                this.showSection(section);
                history.pushState(null, '', `setting.html/${section}`);
            });
        });
    }

    showSection(sectionName) {
        document.querySelectorAll('.nav-item').forEach(item => {
            item.classList.remove('active');
        });
        const navEl = document.querySelector(`[data-section="${sectionName}"]`);
        if (navEl) navEl.classList.add('active');

        document.querySelectorAll('.settings-section').forEach(section => {
            section.classList.remove('active');
        });
        const sec = document.getElementById(`${sectionName}-section`);
        if (sec) sec.classList.add('active');
    }

    setupDeepLinking() {
        window.addEventListener('popstate', () => {
            this.handleRoute();
        });
    }

    handleRoute() {
        const path = window.location.pathname;
        const parts = path.split('/').filter(Boolean);

        if (parts.length >= 1) {
            const section = parts[1] || parts[0] || 'drift';
            this.showSection(section);
        } else {
            this.showSection('drift');
            history.replaceState(null, '', 'setting.html/drift');
        }
    }

    setupSliders() {
        const sliders = [
            'sensorSensitivity',
            'joystickSensitivity',
            'servoSpeed',
            'servoOffset',
            'engineVolume'
        ];

        sliders.forEach(sliderId => {
            const slider = document.getElementById(sliderId);
            const valueDisplay = document.getElementById(`${sliderId}Value`) ||
                (sliderId === 'engineVolume' ? document.getElementById('volumeValue') : null);

            if (slider && valueDisplay) {
                if (this.settings[sliderId] !== undefined) slider.value = this.settings[sliderId];

                if (sliderId === 'engineVolume') {
                    valueDisplay.textContent = `${slider.value}%`;
                } else {
                    valueDisplay.textContent = slider.value;
                }

                this.updateSliderProgress(slider);

                slider.addEventListener('input', (e) => {
                    const value = parseInt(e.target.value);
                    this.settings[sliderId] = value;

                    if (sliderId === 'engineVolume') {
                        valueDisplay.textContent = `${value}%`;
                    } else {
                        valueDisplay.textContent = value;
                    }

                    if (sliderId === 'servoOffset') {
                        valueDisplay.classList.add('animated');
                        setTimeout(() => valueDisplay.classList.remove('animated'), 300);
                    }

                    this.updateSliderProgress(slider);

                    if (sliderId === 'engineVolume') {
                        if (this.settings.batterySaverMode) {
                            this.showToast('Battery saver mode is active', 'warning');
                            return;
                        }
                        this.sendWsMessage('engine_volume', { volume: value });
                    } else if (sliderId === 'sensorSensitivity') {
                        this.sendWsMessage('sensor_sensitivity', { sensitivity: value });
                    } else if (sliderId === 'joystickSensitivity') {
                        this.sendWsMessage('joystick_sensitivity', { sensitivity: value });
                    } else if (sliderId === 'servoSpeed') {
                        this.sendWsMessage('servo_speed', { speed: value });
                    } else if (sliderId === 'servoOffset') {
                        this.sendWsMessage('servo_offset', { offset: value });
                    }

                    this.saveSettings();
                });
            }
        });
    }

    updateSliderProgress(slider) {
        const min = slider.min || 0;
        const max = slider.max || 100;
        const value = slider.value;
        const percentage = ((value - min) / (max - min)) * 100;
        slider.style.background = `linear-gradient(to right, rgba(76, 175, 80, 0.5) 0%, rgba(76, 175, 80, 0.5) ${percentage}%, rgba(76, 175, 80, 0.1) ${percentage}%, rgba(76, 175, 80, 0.1) 100%)`;
    }

    setupToggles() {
        const handbrakeToggle = document.getElementById('handbrakeToggle');
        if (handbrakeToggle) {
            handbrakeToggle.checked = this.settings.handbrake;
            handbrakeToggle.addEventListener('change', (e) => {
                this.settings.handbrake = e.target.checked;
                this.sendWsMessage('handbrake', { enabled: e.target.checked });
                this.saveSettings();
            });
        }
    }

    setupThemes() {
        document.querySelectorAll('.theme-option').forEach(option => {
            option.addEventListener('click', () => {
                const theme = option.dataset.theme;
                document.querySelectorAll('.theme-option').forEach(opt => opt.classList.remove('active'));
                option.classList.add('active');

                this.settings.theme = theme;
                this.applyTheme();
                this.sendWsMessage('theme_change', { theme: theme });
                this.saveSettings();
            });
        });
    }

    updateThemeSelection() {
        document.querySelectorAll('.theme-option').forEach(option => {
            option.classList.remove('active');
            if (option.dataset.theme === this.settings.theme) option.classList.add('active');
        });
    }

    applyTheme() {
        if (window.Theme) Theme.apply(this.settings.theme);   // sets <html data-theme>; colours come from the token sets in idrive.css
    }

    setupLEDControls() {
        this.setupCarLights();
        this.setupAutoLights();
        this.setupTurnSignals();
    }

    setupCarLights() {
        const frontLightsBtn = document.getElementById('frontLightsBtn');
        const tailLightsBtn = document.getElementById('tailLightsBtn');

        if (frontLightsBtn) {
            frontLightsBtn.addEventListener('click', () => {
                const currentState = frontLightsBtn.getAttribute('data-state');
                const newState = currentState === 'off' ? 'on' : 'off';
                frontLightsBtn.setAttribute('data-state', newState);
                this.sendWsMessage('front_lights', { state: newState });
            });
        }

        if (tailLightsBtn) {
            tailLightsBtn.addEventListener('click', () => {
                const currentState = tailLightsBtn.getAttribute('data-state');
                const newState = currentState === 'off' ? 'on' : 'off';
                tailLightsBtn.setAttribute('data-state', newState);
                this.sendWsMessage('tail_lights', { state: newState });
            });
        }
    }

    setupAutoLights() {
        const autoLights = document.getElementById('autoLights');
        const autoHazard = document.getElementById('autoHazard');

        if (autoLights) {
            autoLights.checked = this.settings.autoLights;
            autoLights.addEventListener('change', (e) => {
                this.settings.autoLights = e.target.checked;
                this.sendWsMessage('auto_lights', { enabled: e.target.checked });
                this.saveSettings();
            });
        }

        if (autoHazard) {
            autoHazard.checked = this.settings.autoHazard;
            autoHazard.addEventListener('change', (e) => {
                this.settings.autoHazard = e.target.checked;
                this.sendWsMessage('auto_hazard', { enabled: e.target.checked });
                this.saveSettings();
            });
        }
    }

    setupTurnSignals() {
        let leftSignalInterval = null;
        let rightSignalInterval = null;
        let hazardInterval = null;

        const leftSignalBtn = document.getElementById('leftSignal');
        const rightSignalBtn = document.getElementById('rightSignal');
        const hazardBtn = document.getElementById('hazardLights');
        const leftIndicator = document.getElementById('leftIndicator');
        const rightIndicator = document.getElementById('rightIndicator');

        const clearAllSignals = () => {
            if (leftSignalInterval) {
                clearInterval(leftSignalInterval);
                leftSignalInterval = null;
            }
            if (rightSignalInterval) {
                clearInterval(rightSignalInterval);
                rightSignalInterval = null;
            }
            if (hazardInterval) {
                clearInterval(hazardInterval);
                hazardInterval = null;
            }

            if (leftSignalBtn) leftSignalBtn.classList.remove('active');
            if (rightSignalBtn) rightSignalBtn.classList.remove('active');
            if (hazardBtn) hazardBtn.classList.remove('active');
            if (leftIndicator) leftIndicator.classList.remove('blinking');
            if (rightIndicator) rightIndicator.classList.remove('blinking');

            this.ledStates.leftSignal = false;
            this.ledStates.rightSignal = false;
            this.ledStates.hazard = false;
        };

        if (leftSignalBtn) {
            leftSignalBtn.addEventListener('click', () => {
                if (leftSignalInterval) {
                    clearAllSignals();
                    this.sendWsMessage('turn_signal', { direction: 'off' });
                } else {
                    clearAllSignals();
                    leftSignalBtn.classList.add('active');
                    if (leftIndicator) leftIndicator.classList.add('blinking');
                    this.ledStates.leftSignal = true;
                    this.sendWsMessage('turn_signal', { direction: 'left' });

                    leftSignalInterval = setInterval(() => {
                        console.log('Left signal blinking');
                    }, 500);

                    setTimeout(() => {
                        clearAllSignals();
                        this.sendWsMessage('turn_signal', { direction: 'off' });
                    }, 10000);
                }
            });
        }

        if (rightSignalBtn) {
            rightSignalBtn.addEventListener('click', () => {
                if (rightSignalInterval) {
                    clearAllSignals();
                    this.sendWsMessage('turn_signal', { direction: 'off' });
                } else {
                    clearAllSignals();
                    rightSignalBtn.classList.add('active');
                    if (rightIndicator) rightIndicator.classList.add('blinking');
                    this.ledStates.rightSignal = true;
                    this.sendWsMessage('turn_signal', { direction: 'right' });

                    rightSignalInterval = setInterval(() => {
                        console.log('Right signal blinking');
                    }, 500);

                    setTimeout(() => {
                        clearAllSignals();
                        this.sendWsMessage('turn_signal', { direction: 'off' });
                    }, 10000);
                }
            });
        }

        if (hazardBtn) {
            hazardBtn.addEventListener('click', () => {
                if (hazardInterval) {
                    clearAllSignals();
                    this.sendWsMessage('turn_signal', { direction: 'off' });
                } else {
                    clearAllSignals();
                    hazardBtn.classList.add('active');
                    if (leftIndicator) leftIndicator.classList.add('blinking');
                    if (rightIndicator) rightIndicator.classList.add('blinking');
                    this.ledStates.hazard = true;
                    this.sendWsMessage('turn_signal', { direction: 'hazard' });

                    hazardInterval = setInterval(() => {
                        console.log('Hazard lights blinking');
                    }, 500);
                }
            });
        }
    }

    setupCarControls() {
        const driftAssistToggle = document.getElementById('driftAssistToggle');
        if (driftAssistToggle) {
            driftAssistToggle.checked = this.settings.driftAssist;
            driftAssistToggle.addEventListener('change', (e) => {
                this.settings.driftAssist = e.target.checked;
                this.sendWsMessage('drift_assist', { enabled: e.target.checked });
                this.saveSettings();
            });
        }
    }

    setupSoundControls() {
        const engineSound = document.getElementById('engineSound');
        if (engineSound) {
            engineSound.value = this.settings.engineSound;
            engineSound.addEventListener('change', (e) => {
                this.settings.engineSound = e.target.value;
                this.sendWsMessage('sound_engine_select', { name: e.target.value });
                this.saveSettings();
                this.showToast(`Engine sound changed to: ${e.target.options[e.target.selectedIndex].text}`, 'success');
            });
        }

        const hornSound = document.getElementById('hornSound');
        if (hornSound) {
            hornSound.value = this.settings.hornSound;
            hornSound.addEventListener('change', (e) => {
                this.settings.hornSound = e.target.value;
                this.sendWsMessage('sound_horn_select', { name: e.target.value });
                this.saveSettings();
            });
        }

        const turboSound = document.getElementById('turboSound');
        if (turboSound) {
            turboSound.checked = this.settings.turboSound;
            turboSound.addEventListener('change', (e) => {
                this.settings.turboSound = e.target.checked;
                this.sendWsMessage('sound_turbo_enabled', { enabled: e.target.checked });
                this.saveSettings();
            });
        }

        const turboFlutter = document.getElementById('turboFlutter');
        if (turboFlutter) {
            turboFlutter.checked = this.settings.turboFlutter;
            turboFlutter.addEventListener('change', (e) => {
                this.settings.turboFlutter = e.target.checked;
                this.sendWsMessage('sound_flutter', { enabled: e.target.checked });
                this.saveSettings();
            });
        }

        const pneumaticDump = document.getElementById('pneumaticDump');
        if (pneumaticDump) {
            pneumaticDump.checked = this.settings.pneumaticDump;
            pneumaticDump.addEventListener('change', (e) => {
                this.settings.pneumaticDump = e.target.checked;
                this.sendWsMessage('pneumatic_dump', { enabled: e.target.checked });
                this.saveSettings();
            });
        }

        const turnDemoSound = document.getElementById('turnDemoSound');
        if (turnDemoSound) {
            turnDemoSound.checked = this.settings.turnDemoSound;
            turnDemoSound.addEventListener('change', (e) => {
                this.settings.turnDemoSound = e.target.checked;
                this.sendWsMessage('turn_demo_sound', { enabled: e.target.checked });
                this.saveSettings();
            });
        }
    }

    setupBatteryControls() {
        const batteryType = document.getElementById('batteryType');
        if (batteryType) {
            batteryType.value = this.settings.batteryType;
            batteryType.addEventListener('change', (e) => {
                this.settings.batteryType = e.target.value;
                this.sendWsMessage('battery_type_select', { type: e.target.value });
                this.showToast(`Battery type set to: ${e.target.options[e.target.selectedIndex].text}`, 'success');
                this.saveSettings();
            });
        }

        const lowBatteryAlert = document.getElementById('lowBatteryAlert');
        if (lowBatteryAlert) {
            lowBatteryAlert.checked = this.settings.lowBatteryAlert;
            lowBatteryAlert.addEventListener('change', (e) => {
                this.settings.lowBatteryAlert = e.target.checked;
                this.sendWsMessage('battery_low_alert', { enabled: e.target.checked });
                this.showToast(`Low battery alert ${e.target.checked ? 'enabled' : 'disabled'}`, 'success');
                this.saveSettings();
            });
        }

        const batterySaverMode = document.getElementById('batterySaverMode');
        if (batterySaverMode) {
            batterySaverMode.checked = this.settings.batterySaverMode;
            batterySaverMode.addEventListener('change', (e) => {
                this.settings.batterySaverMode = e.target.checked;

                if (e.target.checked) {
                    this.showToast('Battery saver mode enabled', 'warning');
                } else {
                    this.showToast('Battery saver mode disabled', 'success');
                }

                this.sendWsMessage('battery_saver_mode', { enabled: e.target.checked });
                this.saveSettings();
            });
        }
    }

    setupHexInputs() {
        const hexInputs = ['radioByte1Input', 'radioByte2Input', 'radioByte3Input', 'radioByte4Input', 'radioByte5Input'];

        hexInputs.forEach((inputId, index) => {
            const input = document.getElementById(inputId);
            if (input) {
                const settingKey = `radioByte${index + 1}`;
                input.value = this.settings[settingKey] || '';

                input.addEventListener('input', (e) => {
                    let value = e.target.value.toUpperCase().replace(/[^0-9A-F]/g, '');
                    if (value.length > 2) value = value.slice(0, 2);
                    e.target.value = value;
                    this.settings[settingKey] = value;
                });

                input.addEventListener('blur', (e) => {
                    if (e.target.value.length === 1) {
                        e.target.value = '0' + e.target.value;
                        this.settings[settingKey] = e.target.value;
                    }
                    this.saveSettings();
                });
            }
        });
    }

    setupPneumatics() {
        const frontSlider = document.getElementById('frontSuspension');
        const rearSlider = document.getElementById('rearSuspension');
        const frontIcon = document.getElementById('frontSpringIcon');
        const rearIcon = document.getElementById('rearSpringIcon');
        const frontValue = document.getElementById('frontSpringValue');
        const rearValue = document.getElementById('rearSpringValue');

        const updateSpring = (slider, icon, valueDisplay, settingKey) => {
            if (!slider || !icon || !valueDisplay) return;

            slider.value = this.settings[settingKey];
            valueDisplay.textContent = `${slider.value}mm`;

            const minHeight = 100;
            const maxHeight = 200;
            const minValue = 6;
            const maxValue = 9;
            const value = parseInt(slider.value);
            const height = minHeight + ((value - minValue) / (maxValue - minValue)) * (maxHeight - minHeight);
            icon.style.height = `${height}px`;

            slider.addEventListener('input', (e) => {
                const value = parseInt(e.target.value);
                this.settings[settingKey] = value;
                valueDisplay.textContent = `${value}mm`;

                const height = minHeight + ((value - minValue) / (maxValue - minValue)) * (maxHeight - minHeight);
                icon.style.height = `${height}px`;

                this.sendWsMessage('pneumatics', {
                    front: this.settings.frontSuspension,
                    rear: this.settings.rearSuspension
                });
                this.saveSettings();
            });
        };

        updateSpring(frontSlider, frontIcon, frontValue, 'frontSuspension');
        updateSpring(rearSlider, rearIcon, rearValue, 'rearSuspension');
    }

    initSystemInfo() {
        const systemInfo = {
            cpuTemp: 52,
            voltage: 12.3,
            uptime: "02:41:10",
            firmware: "v1.1.4",
            radioStatus: "OK",
            radioAddress: "0xFF:FF:12:00:00",
            ecuStatus: "OK",
            mpuStatus: "OK",
            freeMemory: "128KB"
        };

        const cpuTemp = document.getElementById('cpuTemp');
        const systemVoltage = document.getElementById('systemVoltage');
        const systemUptime = document.getElementById('systemUptime');
        const firmwareVersion = document.getElementById('firmwareVersion');
        const radioStatus = document.getElementById('radioStatus');
        const radioAddress = document.getElementById('radioAddress');
        const ecuStatus = document.getElementById('ecuStatus');
        const mpuStatus = document.getElementById('mpuStatus');
        const freeMemory = document.getElementById('freeMemory');

        if (cpuTemp) cpuTemp.textContent = `${systemInfo.cpuTemp}°C`;
        if (systemVoltage) systemVoltage.textContent = `${systemInfo.voltage}V`;
        if (systemUptime) systemUptime.textContent = systemInfo.uptime;
        if (firmwareVersion) firmwareVersion.textContent = systemInfo.firmware;
        if (radioStatus) radioStatus.textContent = systemInfo.radioStatus;
        if (radioAddress) radioAddress.textContent = systemInfo.radioAddress;
        if (ecuStatus) ecuStatus.textContent = systemInfo.ecuStatus;
        if (mpuStatus) mpuStatus.textContent = systemInfo.mpuStatus;
        if (freeMemory) freeMemory.textContent = systemInfo.freeMemory;
    }

    applySettings() {
        Object.entries(this.settings).forEach(([key, value]) => {
            const element = document.getElementById(key);
            if (element) {
                if (element.type === 'range') {
                    element.value = value;
                    const valueDisplay = document.getElementById(`${key}Value`) ||
                        (key === 'engineVolume' ? document.getElementById('volumeValue') : null);
                    if (valueDisplay) {
                        valueDisplay.textContent = (key === 'engineVolume') ? `${value}%` : value;
                    }
                    this.updateSliderProgress(element);
                } else if (element.type === 'checkbox') {
                    element.checked = value;
                }
            }
        });

        this.updateThemeSelection();
        this.applyTheme();
    }

    updateCurrentTime() {
        const updateTime = () => {
            const now = new Date();
            const hours = String(now.getHours()).padStart(2, '0');
            const minutes = String(now.getMinutes()).padStart(2, '0');
            const seconds = String(now.getSeconds()).padStart(2, '0');
            const timeElement = document.getElementById('currentTime');
            if (timeElement) {
                timeElement.textContent = `${hours}:${minutes}:${seconds}`;
            }
        };
        updateTime();
        setInterval(updateTime, 1000);
    }

    setupScrollAnimation() {
    }

    formatUptime(seconds) {
        const hours = Math.floor(seconds / 3600);
        const minutes = Math.floor((seconds % 3600) / 60);
        const secs = seconds % 60;
        if (hours > 0) {
            return `${hours}h ${minutes}m`;
        } else if (minutes > 0) {
            return `${minutes}m ${secs}s`;
        } else {
            return `${secs}s`;
        }
    }

    setupWebSocket() {
        const espAddress = "ws://" + window.location.host + "/ws";
        try {
            this.ws = new WebSocket(espAddress);
        } catch (e) {
            console.error('WebSocket create error', e);
            return;
        }

        this.ws.addEventListener('open', () => {
            this.ws.send(JSON.stringify({ page: 'setting' }));
            const statusIndicator = document.getElementById('statusIndicator');
            const statusText = document.getElementById('connectionStatusText');
            if (statusIndicator) statusIndicator.classList.remove('disconnected');
            if (statusText) statusText.textContent = 'Connected';
        });

        this.ws.addEventListener('message', (ev) => {
            try {
                const data = JSON.parse(ev.data);

                if (data.joystick) {
                    this.telemetryFromESP = true;
                    const j = data.joystick;
                    const stick = document.getElementById('joystickStick');
                    if (stick) {
                        const normX = (j.x ?? 0) * 40;
                        const normY = (j.y ?? 0) * 40;
                        stick.style.transform = `translate(calc(-50% + ${normX}px), calc(-50% + ${normY}px))`;
                    }
                    const jx = document.getElementById('joystickX');
                    const jy = document.getElementById('joystickY');
                    if (jx) jx.textContent = (j.x ?? 0).toFixed(2);
                    if (jy) jy.textContent = (j.y ?? 0).toFixed(2);
                }

                if (data.imu) {
                    this.telemetryFromESP = true;
                    const imu = data.imu;
                    const imuCube = document.getElementById('imuCube');
                    if (imuCube) {
                        imuCube.style.transform = `rotateX(${imu.pitch}deg) rotateY(${imu.yaw}deg) rotateZ(${imu.roll}deg)`;
                    }
                    const yawEl = document.getElementById('imuYaw');
                    const pitchEl = document.getElementById('imuPitch');
                    const rollEl = document.getElementById('imuRoll');
                    if (yawEl) yawEl.textContent = `${(imu.yaw ?? 0).toFixed(1)}°`;
                    if (pitchEl) pitchEl.textContent = `${(imu.pitch ?? 0).toFixed(1)}°`;
                    if (rollEl) rollEl.textContent = `${(imu.roll ?? 0).toFixed(1)}°`;
                }

                if (data.battery) {
                    const battery = data.battery;
                    const dv = document.getElementById('deviceVoltage');
                    const rb = document.getElementById('receiverBattery');
                    if (dv && battery.voltage !== undefined) dv.textContent = `${battery.voltage}V`;
                    if (rb && battery.receiver !== undefined) rb.textContent = `${battery.receiver}V`;
                }

                if (data.system) {
                    const sys = data.system;
                    const cpuTemp = document.getElementById('cpuTemp');
                    const radioStatus = document.getElementById('radioStatus');
                    const ecuStatus = document.getElementById('ecuStatus');
                    const mpuStatus = document.getElementById('mpuStatus');
                    const radioAddr = document.getElementById('radioAddress');
                    const systemVoltage = document.getElementById('systemVoltage');
                    const systemUptime = document.getElementById('systemUptime');
                    const firmwareVersion = document.getElementById('firmwareVersion');
                    const freeMemory = document.getElementById('freeMemory');

                    if (cpuTemp && sys.cpuTemp !== undefined) {
                        cpuTemp.textContent = `${sys.cpuTemp}°C`;
                        cpuTemp.className = 'info-value ' + (sys.cpuTemp > 80 ? 'status-error' : sys.cpuTemp > 60 ? 'status-warning' : 'status-ok');
                    }
                    if (radioStatus && sys.radioStatus !== undefined) {
                        radioStatus.textContent = sys.radioStatus;
                        radioStatus.className = 'info-value ' + (sys.radioStatus === 'OK' ? 'status-ok' : 'status-error');
                    }
                    if (ecuStatus && sys.ecuStatus !== undefined) {
                        ecuStatus.textContent = sys.ecuStatus;
                        ecuStatus.className = 'info-value ' + (sys.ecuStatus === 'OK' ? 'status-ok' : 'status-error');
                    }
                    if (mpuStatus && sys.mpuStatus !== undefined) {
                        mpuStatus.textContent = sys.mpuStatus;
                        mpuStatus.className = 'info-value ' + (sys.mpuStatus === 'OK' ? 'status-ok' : 'status-error');
                    }
                    if (radioAddr && sys.radioAddress !== undefined) {
                        radioAddr.textContent = sys.radioAddress;
                    }
                    if (systemVoltage && sys.voltage !== undefined) {
                        systemVoltage.textContent = `${sys.voltage}V`;
                    }
                    if (systemUptime && sys.uptime !== undefined) {
                        systemUptime.textContent = this.formatUptime(sys.uptime);
                    }
                    if (firmwareVersion && sys.firmwareVersion !== undefined) {
                        firmwareVersion.textContent = sys.firmwareVersion;
                    }
                    if (freeMemory && sys.freeMemory !== undefined) {
                        freeMemory.textContent = sys.freeMemory;
                    }
                }

                if (data.time) {
                    const timeElement = document.getElementById('currentTime');
                    if (timeElement) {
                        timeElement.textContent = data.time;
                    }
                }
            } catch (e) {
                console.error('WS message parse error', e);
            }
        });

        this.ws.addEventListener('close', () => {
            this.telemetryFromESP = false;
            const statusIndicator = document.getElementById('statusIndicator');
            const statusText = document.getElementById('connectionStatusText');
            if (statusIndicator) statusIndicator.classList.add('disconnected');
            if (statusText) statusText.textContent = '';
            setTimeout(() => this.setupWebSocket(), 2000);
        });

        this.ws.addEventListener('error', (e) => {
            console.error('WS error', e);
            try { this.ws.close(); } catch (err) { }
        });
    }

    sendToESP(payload) {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            try {
                this.ws.send(JSON.stringify(payload));
            } catch (e) {
                console.error('sendToESP error', e);
            }
        }
    }

    sendWsMessage(type, payload) {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            try {
                this.ws.send(JSON.stringify({ type, ...payload }));
            } catch (e) {
                console.error('sendWsMessage error', e);
            }
        }
    }

    showConfirmModal(title, message, onConfirm) {
        const modal = document.getElementById('confirmModal');
        document.getElementById('modalTitle').textContent = title;
        document.getElementById('modalMessage').textContent = message;
        this.currentAction = onConfirm;
        modal.style.display = 'block';
    }

    showToast(message, type = 'success') {
        const toast = document.createElement('div');
        toast.className = `toast ${type}`;
        toast.textContent = message;
        document.getElementById('toastContainer').appendChild(toast);
        setTimeout(() => {
            toast.style.animation = 'slideInRight 0.3s ease reverse';
            setTimeout(() => {
                if (toast.parentNode) toast.parentNode.removeChild(toast);
            }, 300);
        }, 3000);
    }
}

function calibrateIMU() {
    settingsManager.showToast('IMU calibration started', 'success');
    settingsManager.sendWsMessage('imu_calibrate', {});
    setTimeout(() => {
        settingsManager.showToast('IMU calibration completed', 'success');
        settingsManager.saveSettings();
    }, 2000);
}

function calibrateJoystick() {
    const messageEl = document.getElementById('calibrationMessage');
    settingsManager.calibrationStep = 0;

    messageEl.textContent = 'Step 1: Please hold the joystick in the center.';

    setTimeout(() => {
        const stick = document.getElementById('joystickStick');
        if (stick) {
            const transform = window.getComputedStyle(stick).transform;
            const matrix = new DOMMatrix(transform);
            settingsManager.calibrationValues.calCenter = { x: matrix.m41, y: matrix.m42 };
        }

        settingsManager.sendWsMessage('joystick_cal', {
            calCenter: settingsManager.calibrationValues.calCenter || 512,
            calMax: null,
            calMin: null
        });

        messageEl.textContent = 'Step 2: Please move the joystick to the MAX position.';

        setTimeout(() => {
            settingsManager.calibrationValues.calMax = 1023;

            settingsManager.sendWsMessage('joystick_cal', {
                calCenter: settingsManager.calibrationValues.calCenter || 512,
                calMax: 1023,
                calMin: null
            });

            messageEl.textContent = 'Step 3: Please move the joystick to the MIN position.';

            setTimeout(() => {
                settingsManager.calibrationValues.calMin = 0;

                settingsManager.sendWsMessage('joystick_cal', {
                    calCenter: settingsManager.calibrationValues.calCenter || 512,
                    calMax: 1023,
                    calMin: 0
                });

                messageEl.textContent = 'Calibration complete!';
                settingsManager.showToast('Joystick calibration completed', 'success');

                setTimeout(() => {
                    messageEl.textContent = '';
                }, 2000);

                settingsManager.saveSettings();
            }, 2000);
        }, 2000);
    }, 2000);
}

function applyDriftSettings() {
    settingsManager.saveSettings();
    settingsManager.sendToESP({
        action: 'drift',
        sensor: settingsManager.settings.sensorSensitivity,
        joystick: settingsManager.settings.joystickSensitivity,
        servo: settingsManager.settings.servoSpeed,
        offset: settingsManager.settings.servoOffset
    });
    settingsManager.showToast('Drift assist settings applied', 'success');
}

function resetDriftSettings() {
    document.getElementById('sensorSensitivity').value = 5;
    document.getElementById('joystickSensitivity').value = 7;
    document.getElementById('servoSpeed').value = 6;
    document.getElementById('servoOffset').value = 0;
    document.getElementById('sensorSensitivityValue').textContent = '5';
    document.getElementById('joystickSensitivityValue').textContent = '7';
    document.getElementById('servoSpeedValue').textContent = '6';
    document.getElementById('servoOffsetValue').textContent = '0';
    settingsManager.settings.sensorSensitivity = 5;
    settingsManager.settings.joystickSensitivity = 7;
    settingsManager.settings.servoSpeed = 6;
    settingsManager.settings.servoOffset = 0;
    settingsManager.saveSettings();
    settingsManager.sendToESP({ action: 'driftReset' });
    settingsManager.showToast('Drift settings reset to default', 'success');
}

function updateWiFi() {
    const wifiName = document.getElementById('wifiName').value;
    if (wifiName) {
        settingsManager.sendWsMessage('wifi_update', { ssid: wifiName });
        settingsManager.showToast(`Wi-Fi name updated to: ${wifiName}`, 'success');
    } else {
        settingsManager.showToast('Please enter a Wi-Fi name', 'error');
    }
}

function updateWiFiPassword() {
    const wifiPassword = document.getElementById('wifiPassword').value;
    if (wifiPassword) {
        settingsManager.sendWsMessage('wifi_password_update', { password: wifiPassword });
        settingsManager.showToast('Wi-Fi password updated successfully', 'success');
    } else {
        settingsManager.showToast('Please enter a Wi-Fi password', 'error');
    }
}

function updateRadio() {
    const byte1 = document.getElementById('radioByte1Input').value;
    const byte2 = document.getElementById('radioByte2Input').value;
    const byte3 = document.getElementById('radioByte3Input').value;
    const byte4 = document.getElementById('radioByte4Input').value;
    const byte5 = document.getElementById('radioByte5Input').value;

    if (!byte1 || !byte2 || !byte3 || !byte4 || !byte5) {
        settingsManager.showToast('Please enter all 5 bytes', 'error');
        return;
    }

    const addressString = `0x${byte1}, 0x${byte2}, 0x${byte3}, 0x${byte4}, 0x${byte5}`;

    settingsManager.sendWsMessage('radio_update', {
        address: addressString,
        bytes: [byte1, byte2, byte3, byte4, byte5]
    });
    settingsManager.showToast(`Radio address updated to: ${addressString}`, 'success');
}

function confirmShutdown() {
    settingsManager.showConfirmModal(
        'System Shutdown',
        'This will completely shut down the car system. Are you sure?',
        () => {
            settingsManager.showToast('System shutdown initiated...', 'warning');
            settingsManager.sendWsMessage('device_shutdown', {});
            setTimeout(() => {
                settingsManager.showToast('System shutdown complete', 'success');
            }, 3000);
        }
    );
}

function confirmAction() {
    if (settingsManager.currentAction) {
        settingsManager.currentAction();
        settingsManager.currentAction = null;
    }
    closeModal();
}

function closeModal() {
    document.getElementById('confirmModal').style.display = 'none';
}


// ---- features the firmware does not implement yet: say so instead of faking success
['calibrateIMU', 'calibrateJoystick', 'updateWiFi', 'updateWiFiPassword', 'updateRadio'].forEach(name => {
    window[name] = () => settingsManager.showToast('Not available in the firmware yet', 'warning');
});
function confirmShutdown() { settingsManager.showToast('Shutdown is not available in the firmware yet', 'warning'); }
// =====================================================================
// FIRMWARE BRIDGE  (everything below talks to the ESP32 firmware)
//  - UI actions are translated to {action:'set', key, value}
//  - SAVE keys (stored by the car): driftAssist, engineSound(demo), horn, carSound, flutter,
//    pneumatic, turbo, batteryType  -> sent once, acknowledged by the receiver
//  - every other key is realtime (streamed in each radio packet)
// =====================================================================
const ENGINE_SOUNDS = ['v8_deep', 'v6_sport', 'inline4_turbo', 'v12_supercar', 'electric_motor', 'v8_muscle', 'flat6_racing', 'v10_formula'];
const HORNS = ['classic_horn', 'air_horn', 'musical_horn', 'truck_horn', 'sport_horn', 'melody_horn', 'dual_tone', 'custom_horn'];
const BATTERY_TYPES = ['lipo_2s', 'lipo_3s', 'lipo_4s', 'lipo_5s', 'lipo_6s', 'nimh_6cell', 'nimh_7cell', 'nimh_8cell', 'liion_3s', 'liion_4s'];
const SAVE_KEYS = ['driftAssist', 'engineSound', 'flutter', 'pneumatic', 'horn', 'carSound', 'turbo', 'batteryType'];
const bool = m => (m.enabled ? 1 : 0);

// page message type -> [firmware key, value] (or a list of pairs)
const FW_MAP = {
    engine_volume: m => ['engineVolume', m.volume],
    sensor_sensitivity: m => ['sensorSensitivity', m.sensitivity],
    joystick_sensitivity: m => ['joystickSensitivity', m.sensitivity],
    servo_speed: m => ['servoSpeed', m.speed],
    servo_offset: m => ['servoOffset', m.offset + 50],
    handbrake: m => ['handbrake', bool(m)],
    drift_assist: m => ['driftAssist', bool(m)],
    sound_turbo_enabled: m => ['turbo', bool(m)],
    sound_flutter: m => ['flutter', bool(m)],
    pneumatic_dump: m => ['pneumatic', bool(m)],
    turn_demo_sound: m => ['engineSound', bool(m)],
    battery_saver_mode: m => ['batterySaver', bool(m)],
    auto_lights: m => ['autoLights', bool(m)],
    auto_hazard: m => ['autoHazard', bool(m)],
    battery_low_alert: m => ['lowBatteryAlert', bool(m)],
    front_lights: m => ['ledFront', m.state === 'on' ? 1 : 2],
    tail_lights: m => ['ledRear', m.state === 'on' ? 1 : 2],
    turn_signal: m => ['signal', { off: 0, left: 1, right: 2, hazard: 3 }[m.direction] || 0],
    battery_type_select: m => ['batteryType', Math.max(0, BATTERY_TYPES.indexOf(m.type))],
    sound_engine_select: m => ['carSound', Math.max(0, ENGINE_SOUNDS.indexOf(m.name))],
    sound_horn_select: m => ['horn', Math.max(0, HORNS.indexOf(m.name))],
    pneumatics: m => [['frontSuspension', m.front], ['rearSuspension', m.rear]]
};

// firmware key -> [page setting, converter]
const FW_BIND = {
    engineVolume: ['engineVolume'], sensorSensitivity: ['sensorSensitivity'], joystickSensitivity: ['joystickSensitivity'],
    servoSpeed: ['servoSpeed'], servoOffset: ['servoOffset', v => v - 50], handbrake: ['handbrake', Boolean],
    driftAssist: ['driftAssist', Boolean], turbo: ['turboSound', Boolean], flutter: ['turboFlutter', Boolean],
    pneumatic: ['pneumaticDump', Boolean], engineSound: ['turnDemoSound', Boolean], batterySaver: ['batterySaverMode', Boolean],
    autoLights: ['autoLights', Boolean], autoHazard: ['autoHazard', Boolean], lowBatteryAlert: ['lowBatteryAlert', Boolean],
    carSound: ['engineSound', i => ENGINE_SOUNDS[i]], horn: ['hornSound', i => HORNS[i]], batteryType: ['batteryType', i => BATTERY_TYPES[i]],
    frontSuspension: ['frontSuspension'], rearSuspension: ['rearSuspension']
};
// page setting -> element id of its checkbox
const TOGGLE_ID = { handbrake: 'handbrakeToggle', driftAssist: 'driftAssistToggle', turboSound: 'turboSound', turboFlutter: 'turboFlutter', pneumaticDump: 'pneumaticDump', turnDemoSound: 'turnDemoSound', batterySaverMode: 'batterySaverMode', autoLights: 'autoLights', autoHazard: 'autoHazard', lowBatteryAlert: 'lowBatteryAlert' };

const fwTimers = {};
SettingsManager.prototype.fwSet = function (key, value) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    const send = () => this.sendToESP({ action: 'set', key, value: fwTimers[key] ? fwTimers[key].v : value });
    if (SAVE_KEYS.includes(key)) { send(); this.setSaveChip('pending'); return true; }
    if (fwTimers[key]) { fwTimers[key].v = value; return true; }      // realtime: coalesce fast slider moves
    fwTimers[key] = { v: value };
    setTimeout(() => { send(); delete fwTimers[key]; }, 60);
    return true;
};

SettingsManager.prototype.sendWsMessage = function (type, payload) {
    if (this._fromFw || type === 'theme_change') return true;          // UI is being refreshed from the car
    const map = FW_MAP[type];
    if (!map) { this.showToast('Not available in the firmware yet', 'warning'); return false; }
    const r = map(payload || {});
    (Array.isArray(r[0]) ? r : [r]).forEach(([k, v]) => this.fwSet(k, v));
    return true;
};

// the original page pushes a full "syncSettings" blob; the firmware uses single keys instead
SettingsManager.prototype.sendToESP = function (payload) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    if (payload.action === 'drift') {
        this.fwSet('sensorSensitivity', payload.sensor); this.fwSet('joystickSensitivity', payload.joystick);
        this.fwSet('servoSpeed', payload.servo); this.fwSet('servoOffset', payload.offset + 50);
    } else if (payload.action === 'driftReset') {
        this.fwSet('sensorSensitivity', 5); this.fwSet('joystickSensitivity', 7); this.fwSet('servoSpeed', 6); this.fwSet('servoOffset', 50);
    } else if (payload.action === 'set' || payload.action === 'get' || payload.action === 'sync_save') {
        this.ws.send(JSON.stringify(payload));
    }
};

// hash routing (works from the ESP32 static server, no 404 on reload)
SettingsManager.prototype.setupNavigation = function () {
    document.querySelectorAll('.nav-item').forEach(item => item.addEventListener('click', () => { location.hash = item.dataset.section; }));
    window.addEventListener('hashchange', () => this.handleRoute());
};
SettingsManager.prototype.setupDeepLinking = function () {};
SettingsManager.prototype.handleRoute = function () { this.showSection(location.hash.slice(1) || 'status'); };
SettingsManager.prototype.initSystemInfo = function () {};

SettingsManager.prototype.setSaveChip = function (state) {
    this.saveState = state;
    if (state === 'saved') this.showToast('Saved on the car', 'success');
    if (state === 'failed') this.showToast('The car did not confirm the save - tap "Re-send" in Car', 'error');
};

// ---- live data -> UI
const clampN = (v, a, b) => Math.max(a, Math.min(b, v));
function moveDot(id, x, y) {
    const d = document.getElementById(id);
    if (d) { d.setAttribute('cx', clampN(x, -1, 1) * 80); d.setAttribute('cy', clampN(y, -1, 1) * 80); }
}
const setText = (id, t) => { const e = document.getElementById(id); if (e && e.textContent !== t) e.textContent = t; };

const PARTS = { servo: 'servo', imu: 'imu', radio: 'radio', motor: 'esc' };   // image marker -> telemetry error key
function showVehicleStatus(errors, linked) {
    let faults = 0;
    Object.keys(PARTS).forEach(part => {
        // radio is judged by the link itself; the others are only known while the car answers
        const known = part === 'radio' ? linked !== undefined : !!linked;
        const bad = known && (part === 'radio' ? !linked : !!(errors && errors[PARTS[part]]));
        const cls = !known ? '' : bad ? 'bad' : 'ok';
        const mk = document.getElementById('mk-' + part), st = document.getElementById('st-' + part);
        if (mk) mk.setAttribute('class', 'mk ' + cls);
        if (st) { st.className = 'st ' + cls; st.textContent = !known ? '--' : bad ? 'FAULT' : 'OK'; }
        if (bad) faults++;
    });
    const badge = document.getElementById('vehicleBadge');
    if (badge) {
        badge.className = 'badge ' + (linked === undefined ? '' : faults ? 'bad' : 'ok');
        badge.textContent = linked === undefined ? 'No connection' : !linked ? 'Car not responding' : faults ? faults + ' fault' + (faults > 1 ? 's' : '') : 'All systems OK';
    }
}

SettingsManager.prototype.fwApplyValues = function (values) {
    this._fromFw = true;
    try {
        Object.keys(values).forEach(k => {
            const b = FW_BIND[k]; if (!b) return;
            this.settings[b[0]] = b[1] ? b[1](values[k]) : values[k];
        });
        const s = this.settings;
        Object.keys(TOGGLE_ID).forEach(k => { const e = document.getElementById(TOGGLE_ID[k]); if (e) e.checked = !!s[k]; });
        ['engineSound', 'hornSound', 'batteryType'].forEach(k => { const e = document.getElementById(k); if (e && s[k]) e.value = s[k]; });
        ['sensorSensitivity', 'joystickSensitivity', 'servoSpeed', 'servoOffset', 'engineVolume', 'frontSuspension', 'rearSuspension'].forEach(k => {
            const e = document.getElementById(k);
            if (e) { e.value = s[k]; e.dispatchEvent(new Event('input')); }   // runs the page's own display code
        });
        const lamp = (id, v) => { const e = document.getElementById(id); if (e) e.setAttribute('data-state', v === 1 ? 'on' : 'off'); };
        lamp('frontLightsBtn', values.ledFront); lamp('tailLightsBtn', values.ledRear);
        this.saveSettings();
    } finally { this._fromFw = false; }
};

SettingsManager.prototype.fwOnMessage = function (data) {
    if (data.type === 'settings' && data.values) return this.fwApplyValues(data.values);
    if (data.type === 'save_state') return this.setSaveChip(data.state);
    if (data.system) {
        const s = data.system, set = (id, t, cls) => { const e = document.getElementById(id); if (e) { e.textContent = t; if (cls) e.className = 'info-value ' + cls; } };
        const cls = v => (v === 'OK' ? 'status-ok' : v === 'N/A' ? 'status-warning' : 'status-error');
        set('radioStatus', s.radioStatus, cls(s.radioStatus)); set('ecuStatus', s.ecuStatus, cls(s.ecuStatus)); set('mpuStatus', s.mpuStatus, cls(s.mpuStatus));
        set('radioAddress', s.radioAddress); set('firmwareVersion', s.firmwareVersion); set('freeMemory', s.freeMemory);
        set('systemUptime', this.formatUptime(s.uptime)); set('cpuTemp', '--'); set('systemVoltage', '--');
        return;
    }
    if (data.page === 'dashboard') {
        const j = data.joystick || { x: 0, y: 0 };
        moveDot('joystickDot', j.x, j.y); setText('joystickX', j.x.toFixed(2)); setText('joystickY', j.y.toFixed(2));
        const m = data.imu;
        if (m) {
            moveDot('imuDot', m.valid ? m.roll / 45 : 0, m.valid ? m.pitch / 45 : 0);
            setText('imuYaw', m.yaw.toFixed(1) + '°'); setText('imuPitch', m.pitch.toFixed(1) + '°'); setText('imuRoll', m.roll.toFixed(1) + '°');
        }
        if (data.battery && data.battery.receiver) setText('receiverBattery', data.battery.receiver.toFixed(1) + 'V');
        showVehicleStatus(data.errors, !!data.linked);
    }
};

SettingsManager.prototype.setupWebSocket = function () {
    if (!location.host || location.protocol === 'file:') { showVehicleStatus(null, undefined); return; }
    try { this.ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws'); }
    catch (e) { return; }
    const dot = document.getElementById('statusIndicator'), txt = document.getElementById('connectionStatusText');
    this.ws.addEventListener('open', () => {
        this.ws.send(JSON.stringify({ page: 'settings' })); this.ws.send(JSON.stringify({ action: 'get' }));
        if (dot) dot.classList.remove('disconnected'); if (txt) txt.textContent = 'Connected';
    });
    this.ws.addEventListener('message', ev => { try { this.fwOnMessage(JSON.parse(ev.data)); } catch (e) { console.error('WS message', e); } });
    this.ws.addEventListener('close', () => {
        showVehicleStatus(null, undefined);
        if (dot) dot.classList.add('disconnected'); if (txt) txt.textContent = 'Disconnected';
        setTimeout(() => this.setupWebSocket(), 2000);
    });
    this.ws.addEventListener('error', () => { try { this.ws.close(); } catch (e) { /* ignore */ } });
};

const settingsManager = new SettingsManager();

window.addEventListener('click', (event) => {
    const modal = document.getElementById('confirmModal');
    if (event.target === modal) {
        closeModal();
    }
});
