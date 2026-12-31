<script setup lang="ts">
// Phone number with its country code picked from a list (user, 17/12/2026: "phone number has the country code to choose
// from the dropdown"). The model is the full number, +<code><number> (the leading 0 of the number dropped), which the
// API keeps as given (OpsOrderController::phone). Every country (user, 31/12/2026), the same list as the kiosk's
// country_codes.dart: the most used first, then A to Z.
const model = defineModel<string>({ default: '' })

const COUNTRIES = [
    ['Malaysia', '60'], ['Singapore', '65'], ['Thailand', '66'], ['Indonesia', '62'], ['Brunei', '673'], ['Philippines', '63'],
    ['Vietnam', '84'], ['Cambodia', '855'], ['Laos', '856'], ['Myanmar', '95'], ['China', '86'], ['Hong Kong', '852'], ['Taiwan', '886'],
    ['Japan', '81'], ['South Korea', '82'], ['India', '91'], ['Bangladesh', '880'], ['Pakistan', '92'], ['Nepal', '977'],
    ['Sri Lanka', '94'], ['Saudi Arabia', '966'], ['United Arab Emirates', '971'], ['Australia', '61'], ['New Zealand', '64'],
    ['United Kingdom', '44'], ['United States / Canada', '1'], ['Afghanistan', '93'], ['Albania', '355'], ['Algeria', '213'],
    ['American Samoa', '1684'], ['Andorra', '376'], ['Angola', '244'], ['Anguilla', '1264'], ['Antigua and Barbuda', '1268'],
    ['Argentina', '54'], ['Armenia', '374'], ['Aruba', '297'], ['Ascension Island', '247'], ['Austria', '43'], ['Azerbaijan', '994'],
    ['Bahamas', '1242'], ['Bahrain', '973'], ['Barbados', '1246'], ['Belarus', '375'], ['Belgium', '32'], ['Belize', '501'],
    ['Benin', '229'], ['Bermuda', '1441'], ['Bhutan', '975'], ['Bolivia', '591'], ['Bosnia and Herzegovina', '387'], ['Botswana', '267'],
    ['Brazil', '55'], ['British Indian Ocean Territory', '246'], ['British Virgin Islands', '1284'], ['Bulgaria', '359'],
    ['Burkina Faso', '226'], ['Burundi', '257'], ['Cameroon', '237'], ['Cape Verde', '238'], ['Cayman Islands', '1345'],
    ['Central African Republic', '236'], ['Chad', '235'], ['Chile', '56'], ['Colombia', '57'], ['Comoros', '269'], ['Congo', '242'],
    ['Congo (DR)', '243'], ['Cook Islands', '682'], ['Costa Rica', '506'], ['Croatia', '385'], ['Cuba', '53'],
    ['Curacao / Caribbean Netherlands', '599'], ['Cyprus', '357'], ['Czech Republic', '420'], ['Denmark', '45'], ['Djibouti', '253'],
    ['Dominica', '1767'], ['Dominican Republic', '1809'], ['Dominican Republic', '1829'], ['Dominican Republic', '1849'],
    ['Ecuador', '593'], ['Egypt', '20'], ['El Salvador', '503'], ['Equatorial Guinea', '240'], ['Eritrea', '291'], ['Estonia', '372'],
    ['Eswatini', '268'], ['Ethiopia', '251'], ['Falkland Islands', '500'], ['Faroe Islands', '298'], ['Fiji', '679'], ['Finland', '358'],
    ['France', '33'], ['French Guiana', '594'], ['French Polynesia', '689'], ['Gabon', '241'], ['Gambia', '220'], ['Georgia', '995'],
    ['Germany', '49'], ['Ghana', '233'], ['Gibraltar', '350'], ['Greece', '30'], ['Greenland', '299'], ['Grenada', '1473'],
    ['Guadeloupe / Saint Martin', '590'], ['Guam', '1671'], ['Guatemala', '502'], ['Guinea', '224'], ['Guinea-Bissau', '245'],
    ['Guyana', '592'], ['Haiti', '509'], ['Honduras', '504'], ['Hungary', '36'], ['Iceland', '354'], ['Iran', '98'], ['Iraq', '964'],
    ['Ireland', '353'], ['Israel', '972'], ['Italy / Vatican City', '39'], ['Ivory Coast', '225'], ['Jamaica', '1658'],
    ['Jamaica', '1876'], ['Jordan', '962'], ['Kenya', '254'], ['Kiribati', '686'], ['Kosovo', '383'], ['Kuwait', '965'],
    ['Kyrgyzstan', '996'], ['Latvia', '371'], ['Lebanon', '961'], ['Lesotho', '266'], ['Liberia', '231'], ['Libya', '218'],
    ['Liechtenstein', '423'], ['Lithuania', '370'], ['Luxembourg', '352'], ['Macau', '853'], ['Madagascar', '261'], ['Malawi', '265'],
    ['Maldives', '960'], ['Mali', '223'], ['Malta', '356'], ['Marshall Islands', '692'], ['Martinique', '596'], ['Mauritania', '222'],
    ['Mauritius', '230'], ['Mexico', '52'], ['Micronesia', '691'], ['Moldova', '373'], ['Monaco', '377'], ['Mongolia', '976'],
    ['Montenegro', '382'], ['Montserrat', '1664'], ['Morocco / Western Sahara', '212'], ['Mozambique', '258'], ['Namibia', '264'],
    ['Nauru', '674'], ['Netherlands', '31'], ['New Caledonia', '687'], ['Nicaragua', '505'], ['Niger', '227'], ['Nigeria', '234'],
    ['Niue', '683'], ['Norfolk Island', '672'], ['North Korea', '850'], ['North Macedonia', '389'], ['Northern Mariana Islands', '1670'],
    ['Norway', '47'], ['Oman', '968'], ['Palau', '680'], ['Palestine', '970'], ['Panama', '507'], ['Papua New Guinea', '675'],
    ['Paraguay', '595'], ['Peru', '51'], ['Poland', '48'], ['Portugal', '351'], ['Puerto Rico', '1787'], ['Puerto Rico', '1939'],
    ['Qatar', '974'], ['Reunion / Mayotte', '262'], ['Romania', '40'], ['Russia / Kazakhstan', '7'], ['Rwanda', '250'],
    ['Saint Helena', '290'], ['Saint Kitts and Nevis', '1869'], ['Saint Lucia', '1758'], ['Saint Pierre and Miquelon', '508'],
    ['Saint Vincent and the Grenadines', '1784'], ['Samoa', '685'], ['San Marino', '378'], ['Sao Tome and Principe', '239'],
    ['Senegal', '221'], ['Serbia', '381'], ['Seychelles', '248'], ['Sierra Leone', '232'], ['Sint Maarten', '1721'], ['Slovakia', '421'],
    ['Slovenia', '386'], ['Solomon Islands', '677'], ['Somalia', '252'], ['South Africa', '27'], ['South Sudan', '211'], ['Spain', '34'],
    ['Sudan', '249'], ['Suriname', '597'], ['Sweden', '46'], ['Switzerland', '41'], ['Syria', '963'], ['Tajikistan', '992'],
    ['Tanzania', '255'], ['Timor-Leste', '670'], ['Togo', '228'], ['Tokelau', '690'], ['Tonga', '676'], ['Trinidad and Tobago', '1868'],
    ['Tunisia', '216'], ['Turkey', '90'], ['Turkmenistan', '993'], ['Turks and Caicos Islands', '1649'], ['Tuvalu', '688'],
    ['Uganda', '256'], ['Ukraine', '380'], ['Uruguay', '598'], ['US Virgin Islands', '1340'], ['Uzbekistan', '998'], ['Vanuatu', '678'],
    ['Venezuela', '58'], ['Wallis and Futuna', '681'], ['Yemen', '967'], ['Zambia', '260'], ['Zimbabwe', '263'],
] as const
const items = COUNTRIES.map(([name, c]) => ({ label: `+${c} ${name}`, value: c as string }))
// Longest code first, so +673 is not read as +67…
const byLength = [...COUNTRIES].map(([, c]) => c).sort((a, b) => b.length - a.length)

// The leading 0 is part of the number there, also from abroad: Italy, San Marino, Ivory Coast, Congo.
const KEEPS_ZERO = ['39', '378', '225', '242']

const code = ref('60')
const local = ref('')

// Split a number set from outside (Copy from, a reset) into code + number.
watch(model, (v) => {
    if (v === compose()) return
    const digits = (v ?? '').replace(/\D/g, '')
    const found = (v ?? '').startsWith('+') ? byLength.find((c) => digits.startsWith(c)) : undefined
    if (found) {
        code.value = found
        local.value = digits.slice(found.length)
    } else {
        local.value = digits
    }
}, { immediate: true })

function compose(): string {
    const typed = local.value.replace(/\D/g, '')
    const digits = KEEPS_ZERO.includes(code.value) ? typed : typed.replace(/^0+/, '')
    return digits ? `+${code.value}${digits}` : ''
}
watch([code, local], () => { model.value = compose() })
</script>

<template>
    <div class="flex w-full gap-2">
        <USelectMenu v-model="code" :items="items" value-key="value" class="w-28 shrink-0" :search-input="{ placeholder: 'Country…' }">
            <template #default>+{{ code }}</template>
        </USelectMenu>
        <UInput v-model="local" inputmode="tel" placeholder="12 345 6789" class="w-full" />
    </div>
</template>
