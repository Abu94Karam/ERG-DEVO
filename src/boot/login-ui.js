
    window.showLoginFields = () => {
        document.getElementById('entryOptions')?.classList.add('hidden');
        document.getElementById('loginFields')?.classList.remove('hidden');
        document.getElementById('subFields')?.classList.add('hidden');

        // إعادة ضبط حالة اختيار النوع كل مرة تُفتح الشاشة من جديد
        window._loginType = null;
        document.getElementById('codeInputWrap')?.classList.add('hidden');
        document.getElementById('loginActionBtns')?.classList.add('hidden');
        document.getElementById('loginTypeSelector')?.classList.remove('hidden');
    };

    window.showSubscriptionDetails = () => {
        document.getElementById('entryOptions')?.classList.add('hidden');
        document.getElementById('subFields')?.classList.remove('hidden');
        document.getElementById('loginFields')?.classList.add('hidden');
        document.getElementById('manualCustomizeSection')?.classList.add('hidden');
        document.getElementById('manualToggleLink')?.classList.add('hidden');
        document.getElementById('packagesStepView')?.classList.remove('hidden');
        if (window.loadPublicPackages) window.loadPublicPackages();
    };

    window.resetEntryUI = () => {
        document.getElementById('entryOptions')?.classList.remove('hidden');
        document.getElementById('loginFields')?.classList.add('hidden');
        document.getElementById('subFields')?.classList.add('hidden');
        document.getElementById('trialFields')?.classList.add('hidden');
        window._loginType = null;
        document.getElementById('codeInputWrap')?.classList.add('hidden');
        document.getElementById('loginActionBtns')?.classList.add('hidden');
        document.getElementById('loginTypeSelector')?.classList.remove('hidden');
        const msgLabel = document.getElementById('loginMsg');
        if (msgLabel) msgLabel.innerText = '';
    };

    window.selectLoginType = (type) => {
        window._loginType = type;

        ['leader', 'member', 'admin'].forEach(t => {
            const btn = document.getElementById('loginTypeBtn_' + t);
            if (btn) btn.style.outline = (t === type) ? '2px solid white' : 'none';
        });

        document.getElementById('codeInputWrap')?.classList.remove('hidden');
        document.getElementById('loginActionBtns')?.classList.remove('hidden');

        const prefixRow = document.getElementById('prefixedInputRow');
        const passwordInput = document.getElementById('activationInput');
        const prefixLabel = document.getElementById('codePrefixLabel');
        const suffixInput = document.getElementById('activationInputSuffix');

        if (type === 'admin') {
            // الإدارة: أظهر OTP الأول قبل حقل الرمز
            if (window.AUTH_APP_ENABLED) {
                window._adminOtpPhase = 1;
                const otpTitle = document.getElementById('otpModalTitle');
                const otpSub = document.getElementById('otpModalSubtitle');
                if (otpTitle) otpTitle.textContent = '🔐 التحقق الأول';
                if (otpSub) otpSub.textContent = 'أدخل كود Google Authenticator للمتابعة';
                document.getElementById('otpInput').value = '';
                document.getElementById('otpModal').classList.replace('hidden', 'flex');
                return;
            }
            // إذا كانت المصادقة معطلة: أظهر حقل الرمز مباشرة
            prefixRow?.classList.add('hidden');
            passwordInput?.classList.remove('hidden');
            if (passwordInput) passwordInput.value = '';
        } else {
            // قائد أو عضو: بادئة ثابتة + حقل لاحقة
            passwordInput?.classList.add('hidden');
            prefixRow?.classList.remove('hidden');
            if (prefixLabel) prefixLabel.textContent = '•••'; // إخفاء أمني — النوع الفعلي يبقى محفوظاً بمنطق activateApp() ولا يتأثر
            if (suffixInput) suffixInput.value = '';
            suffixInput?.focus();
        }
    };

