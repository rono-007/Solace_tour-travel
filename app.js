// Set the agency's international WhatsApp number, including country code.
const agencyNumber = '';
const places = [
  ['Bali','Quiet mornings above the rice terraces.','International Tours','Honeymoon Packages','Group Tours'],
  ['Sikkim','Monastery courtyards and high mountain roads.','Domestic Tours','Group Tours'],
  ['Europe','An afternoon along the Thames.','International Tours','Group Tours'],
  ['Maldives','Walk from the palms into the lagoon.','International Tours','Honeymoon Packages']
];
const journeys = [
  ['Domestic Tours','Closer to home','compass'],
  ['International Tours','Across borders','globe'],
  ['Honeymoon Packages','Time for two','heart'],
  ['Group Tours','Better together','users']
];
const $ = selector => document.querySelector(selector);
const icon = name => '<i aria-hidden="true" style="--icon:url(assets/icons/'+name+'.svg)"></i>';
const whatsapp = message => 'https://wa.me/'+agencyNumber+'?text='+encodeURIComponent(message);
let adults = 2;
let selectedCard;
document.querySelectorAll('[data-i]').forEach(el=>el.style.setProperty('--icon','url(assets/icons/'+el.dataset.i+'.svg)'));
document.querySelectorAll('.book').forEach(link=>link.href=whatsapp('Hello Solace! I’d like help planning a trip.'));
$('.services').innerHTML = [['shield-check','Travel planning'],['sparkles','Tour experiences'],['headphones','Trip support'],['leaf','Curated itineraries']].map(([i,title])=>'<span>'+icon(i)+title+'</span>').join('');
for(const [title,caption,i] of journeys){
  const link=document.createElement('a');
  link.href='#packages';
  link.textContent=title;
  $('nav').append(link);
  const button=document.createElement('button');
  button.innerHTML=icon(i)+'<span>'+title+'</span><small>'+caption+'</small>';
  $('.journeyGrid').append(button);
  for(const el of [link,button]) el.onclick=event=>{
    event.preventDefault();
    $('#dest').value='';
    toggleMenu(false);
    filter(title);
  };
}
for(const [name] of places) $('#dest').add(new Option(name,name));
function toggleMenu(open){
  $('nav').classList.toggle('open',open);
  $('.menu').setAttribute('aria-expanded',open);
}
$('.menu').onclick=()=>toggleMenu(!$('nav').classList.contains('open'));
$('.home').onclick=()=>toggleMenu(false);
function showStepper(open){
  $('#stepper').hidden=!open;
  $('#party').setAttribute('aria-expanded',open);
}
$('#party').onclick=()=>showStepper($('#stepper').hidden);
function updateAdults(delta){
  adults=Math.max(1,adults+delta);
  $('#partyText').textContent=adults+(adults===1?' adult':' adults');
  $('output').textContent=adults;
  $('#minus').disabled=adults===1;
}
$('#plus').onclick=()=>updateAdults(1);
$('#minus').onclick=()=>updateAdults(-1);
document.addEventListener('click',event=>{
  if(!event.target.closest('.party')) showStepper(false);
  if(!event.target.closest('header')) toggleMenu(false);
});
document.addEventListener('keydown',event=>{
  if(event.key==='Escape'){
    if(!$('#stepper').hidden){showStepper(false);$('#party').focus();}
    else if($('nav').classList.contains('open')){toggleMenu(false);$('.menu').focus();}
    else if(!$('#preview').hidden) closePreview();
  }
});
$('#date').onchange=()=>$('#dateText').textContent=$('#date').valueAsDate?.toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'})||'Select date';
$('.finder').onsubmit=event=>{event.preventDefault();showStepper(false);filter($('#dest').value);};
$('.all').onclick=()=>{$('#dest').value='';filter('');};
function filter(value,initial=false){
  const matches=places.filter(place=>!value||place[0]===value||place.slice(2).includes(value));
  $('#preview').hidden=true;
  $('.cards').replaceChildren();
  for(const place of matches){
    const [name,caption]=place;
    const card=document.createElement('button');
    card.className='card';
    card.innerHTML='<span class="photo"><img alt="" src="assets/place-'+places.indexOf(place)+'.webp"></span><strong>'+name+'<b aria-hidden="true">↗</b></strong><small>'+caption+'</small>';
    $('.cards').append(card);
    card.onclick=()=>{
      selectedCard=card;
      $('#preview h3').textContent=name;
      $('textarea').value='Hello Solace! I’m interested in '+name+' for '+$('#partyText').textContent+($('#date').value?' on '+$('#dateText').textContent:'')+'. Could you help me plan my trip?';
      syncMessage();
      $('#preview').hidden=false;
      $('#preview').focus();
    };
  }
  if(!initial){
    $('#status').textContent=(value?value+' · ':'')+matches.length+' package'+(matches.length===1?'':'s');
    $('#packages').focus({preventScroll:true});
    $('#packages').scrollIntoView();
  }
}
function closePreview(){$('#preview').hidden=true;selectedCard?.focus();}
function syncMessage(){$('.enquire').href=whatsapp($('textarea').value);}
$('.close').onclick=closePreview;
$('textarea').oninput=syncMessage;
filter('',true);
