----- keys -----

key progress {
redistype : array
interpreted : 2 dimensional array with row major(3 rows)
}

key question{
redistype : JSON
interpreted as jSon
fields{
question:string;
answer:string;
set_index:number;
image_url:string;
timeOut:number;
level:number;
}
}

key questionSet {
noOfquestion:number;
title:string;
desc:string;
}

key domain{
id:number;
title:string;
desc:string;
}

---- key identifier collective pattern -----
